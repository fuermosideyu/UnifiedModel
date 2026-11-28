const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

function placeholder(value) {
  if (typeof value === 'string') return /(^example-|example\.invalid|^http[\\/:]*xxxx$)/i.test(value);
  if (Array.isArray(value)) return value.some(placeholder);
  return value && typeof value === 'object' ? Object.values(value).some(placeholder) : false;
}

function resolveRepositoryAccess(resource, binding, repositorySources, hostLocalBindings) {
  const reasons = [];
  const parameters = binding.selection_parameters || {};
  if (resource.access_mode !== 'repository_files') reasons.push('Repository binding does not match resource access mode');
  if (binding.runbook_ref || binding.entry_ref) reasons.push('Repository file binding must not select a Runbook entry');
  const relativePath = parameters.content_relative_path;
  if (typeof relativePath !== 'string' || !relativePath.trim() || /(^[\\/]|[:\x00-\x1f]|(^|[\\/])\.\.([\\/]|$))/.test(relativePath)) reasons.push('Invalid repository-relative content path');
  if (resource.content_relative_path !== relativePath) reasons.push('Repository content path does not match resource scope');
  const sources = repositorySources.filter(s => s.resource_id === parameters.repository_resource_id);
  if (sources.length !== 1 || sources[0].source_kind !== 'code_repository') reasons.push('Missing or ambiguous repository source');
  const source = sources.length === 1 ? sources[0] : undefined;
  const localPath = hostLocalBindings[parameters.repository_resource_id];
  const hasLocalBinding = typeof localPath === 'string' && (path.win32.isAbsolute(localPath) || path.posix.isAbsolute(localPath));
  const hasURL = source?.repository_url_status === 'configured' && typeof source.repository_url === 'string' && source.repository_url.trim();
  if (!hasURL && !hasLocalBinding) reasons.push('Repository location is not configured; verify a real URL or explicit host-local binding');
  if (source?.repository_url_status === 'placeholder') reasons.push('Placeholder repository source cannot be executed');
  if (binding.binding_status !== 'configured' || binding.executable !== true) reasons.push('Resource binding is not configured for execution');
  if (placeholder([parameters, source?.repository_url])) reasons.push('Placeholder repository location or selector cannot be executed');
  return {
    resource_id: resource.resource_id,
    operation: binding.operation,
    access_mode: 'repository_files',
    selection_parameters: parameters,
    repository_url: source?.repository_url,
    status: reasons.length ? 'blocked' : 'ready',
    reasons: [...new Set(reasons)],
    host_verification_required: true
  };
}

function resolveAccess(resource, elements, operation, repositorySources = [], hostLocalBindings = {}) {
  assert(resource && typeof resource.resource_id === 'string', 'A selected resource is required');
  assert(Array.isArray(elements), 'Model elements must be an array');
  assert(Array.isArray(repositorySources), 'Repository sources must be an array');
  const bindings = Array.isArray(resource.access_bindings) ? resource.access_bindings : [];
  const selected = bindings.filter(b => !operation || b.operation === operation);
  if (!selected.length) return [{ resource_id: resource.resource_id, status: 'blocked', reasons: ['No access binding for this resource/operation'] }];
  return selected.map(b => {
    if (bindings.filter(candidate => candidate.operation === b.operation).length !== 1) {
      return { resource_id: resource.resource_id, operation: b.operation, status: 'blocked', reasons: ['Ambiguous access bindings for this resource/operation'], host_verification_required: true };
    }
    if (b.access_mode === 'repository_files') return resolveRepositoryAccess(resource, b, repositorySources, hostLocalBindings);
    const reasons = [];
    const ref = b.runbook_ref || {};
    const entry = b.entry_ref || {};
    const mode = b.access_mode || resource.access_mode;
    const expectedSection = { mcp: 'toolkits', skill: 'skills' }[mode];
    if (mode !== resource.access_mode) reasons.push('Binding access mode does not match resource access mode');
    if (!expectedSection || entry.section !== expectedSection) reasons.push('Entry section does not match resource access mode');
    const result = { resource_id: resource.resource_id, operation: b.operation, runbook_ref: ref, entry_ref: entry, selection_parameters: b.selection_parameters || {} };
    const sets = elements.filter(m => m.kind === 'runbook_set' && m.kind === ref.kind && m.domain === ref.domain && m.name === ref.name);
    const domain = resource.__domain__ || ref.domain;
    const type = resource.__entity_type__ || '知识库';
    const links = elements.filter(m => m.kind === 'runbook_link' && m.spec?.src?.domain === domain && m.spec?.src?.kind === 'entity_set' && m.spec?.src?.name === type && m.spec?.dest?.domain === ref.domain && m.spec?.dest?.kind === ref.kind && m.spec?.dest?.name === ref.name);
    const applicable = links.some(m => {
      const filter = m.spec.filter_by_entity;
      if (!filter) return true;
      const match = /^resource_id\s*=\s*'([^']+)'$/.exec(filter);
      return match && match[1] === resource.resource_id;
    });
    if (!applicable) reasons.push('No verified applicable RunbookLink');
    if (sets.length !== 1) reasons.push('Missing or ambiguous RunbookSet reference');
    const set = sets.length === 1 ? sets[0] : undefined;
    if (!['skills', 'toolkits'].includes(entry.section)) reasons.push('Unsupported entry section');
    const entries = set && ['skills', 'toolkits'].includes(entry.section) ? (set.spec?.[entry.section] || []).filter(x => x.name === entry.name) : [];
    if (entries.length !== 1) reasons.push('Missing or ambiguous entry reference');
    const declaration = entries.length === 1 ? entries[0] : undefined;
    if (entry.section === 'skills' && declaration) {
      result.skill_id = `${ref.domain}@runbook_set@${ref.name}@skills@${declaration.name}`;
      result.skill_name = declaration.name;
      if (declaration.name === 'test-knowledge-orchestrator') reasons.push('Orchestrator cannot be a resource access target');
      if (declaration.metadata?.binding_status !== 'configured' || declaration.metadata?.executable !== 'true') reasons.push('Skill declaration is not configured for host execution');
    }
    if (entry.section === 'toolkits' && declaration) {
      const tools = (declaration.tools || []).filter(t => t.name === entry.tool_name);
      if (declaration.toolkit_type !== 'mcp') reasons.push('This resolver supports only MCP Toolkit bindings');
      if (tools.length !== 1) reasons.push('Missing or ambiguous tool reference');
      result.mcp_server_ref = declaration.properties?.host_binding_ref;
      result.mcp_tool_name = entry.tool_name;
      if (!result.mcp_server_ref) reasons.push('Missing host MCP reference');
      for (const value of [declaration.properties, tools[0]?.properties]) {
        if (value?.binding_status !== 'configured' || value?.executable !== 'true') reasons.push('MCP declaration is not configured for host execution');
      }
    }
    if (b.binding_status !== 'configured' || b.executable !== true) reasons.push('Resource binding is not configured for execution');
    if (placeholder([entry, b.selection_parameters, result.mcp_server_ref, result.skill_name])) reasons.push('Placeholder name or selector cannot be executed');
    return { ...result, status: reasons.length ? 'blocked' : 'ready', reasons: [...new Set(reasons)], host_verification_required: true };
  });
}

module.exports = { resolveAccess, placeholder };
if (require.main === module) {
  try {
    const file = process.argv[2];
    assert(file, 'Usage: node resolve-access.cjs input.json');
    const input = JSON.parse(fs.readFileSync(file, 'utf8'));
    console.log(JSON.stringify(resolveAccess(input.resource, input.models?.elements || input.models, input.operation, input.repository_sources || [], input.host_local_bindings || {}), null, 2));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
