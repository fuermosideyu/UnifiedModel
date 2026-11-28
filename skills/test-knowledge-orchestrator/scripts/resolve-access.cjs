const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

function placeholder(value) {
  if (typeof value === 'string') return /(^example-|example\.invalid|^http[\\/:]*xxxx$|xx平台|【占位|待填写)/i.test(value);
  if (Array.isArray(value)) return value.some(placeholder);
  return value && typeof value === 'object' ? Object.values(value).some(placeholder) : false;
}

function publicURL(value) {
  if (typeof value !== 'string' || value !== value.trim() || placeholder(value)) return false;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !!url.hostname && !url.username && !url.password && !url.hash &&
      ![...url.searchParams.keys()].some(k => /^(access_token|token|api[_-]?key|secret|password|authorization)$/i.test(k));
  } catch { return false; }
}

// Portable metadata only; the host resolves credentials and performs all setup.
function resolveMcpConnection(declaration) {
  const c = declaration.configs?.connection || {};
  const reasons = [];
  const result = { transport: c.transport };
  if (c.status !== 'configured') reasons.push('MCP connection is not configured');
  if (['streamable_http', 'sse'].includes(c.transport)) {
    if (!publicURL(c.url)) reasons.push('MCP requires a complete non-placeholder endpoint URL without embedded credentials');
    else result.url = c.url;
    if (c.command || c.args || c.env_refs) reasons.push('Remote MCP must not contain stdio launch settings');
  } else if (c.transport === 'stdio') {
    if (typeof c.command !== 'string' || !c.command.trim() || !Array.isArray(c.args) || !c.args.every(a => typeof a === 'string') || placeholder([c.command, c.args])) reasons.push('stdio MCP requires a configured command and argument array');
    else { result.command = c.command; result.args = c.args; }
    if (c.url) reasons.push('stdio MCP must not use a remote endpoint URL');
    if (c.env_refs && (typeof c.env_refs !== 'object' || Array.isArray(c.env_refs) || !Object.values(c.env_refs).every(v => typeof v === 'string' && /^[A-Z_][A-Z0-9_]*$/.test(v)))) reasons.push('stdio environment settings must be host environment-variable references');
    else if (c.env_refs) result.env_refs = c.env_refs;
  } else reasons.push('Unsupported MCP transport');
  const auth = c.authentication || {};
  if (!['none', 'oauth', 'host_managed'].includes(auth.method)) reasons.push('MCP authentication method is not configured');
  if (auth.method === 'host_managed' && (typeof auth.credential_ref !== 'string' || !auth.credential_ref.trim() || placeholder(auth.credential_ref))) reasons.push('MCP authentication requires a non-placeholder host credential reference');
  if (c.headers || c.env || Object.keys(auth).some(k => !['method', 'credential_ref'].includes(k))) reasons.push('Shared MCP metadata must contain credential references, not inline credential values');
  result.authentication = { method: auth.method, ...(auth.credential_ref ? { credential_ref: auth.credential_ref } : {}) };
  return { ...result, status: reasons.length ? 'blocked' : 'ready', reasons };
}

function resolveInstallation(declaration, kind, connection) {
  const m = declaration.metadata || {};
  const config = kind === 'mcp' ? (declaration.configs?.installation || {}) : {
    status: m.installation_status, mode: m.installation_mode, package_url: declaration.skill_url,
    version: m.installation_version, documentation_url: m.installation_documentation_url,
    instructions: m.installation_instructions
  };
  const expected = kind === 'skill' ? 'install_skill' : connection?.transport === 'stdio' ? 'install_package' : 'register_remote';
  const reasons = [];
  if (config.status !== 'configured') reasons.push('Tool-specific installation information is not configured');
  if (config.mode !== expected) reasons.push('Installation mode does not match capability transport/type');
  if (typeof config.instructions !== 'string' || !config.instructions.trim() || placeholder(config.instructions)) reasons.push('Tool-specific installation instructions are missing or placeholder');
  if (config.documentation_url && !publicURL(config.documentation_url)) reasons.push('Installation documentation URL is invalid or placeholder');
  if (kind === 'mcp' && connection?.status !== 'ready') reasons.push('MCP connection contract is not ready for setup');
  if (expected !== 'register_remote') {
    if (!publicURL(config.package_url)) reasons.push('Installation requires a complete trusted package URL');
    if (typeof config.version !== 'string' || !config.version.trim() || placeholder(config.version) || /^(latest|main|master)$/i.test(config.version)) reasons.push('Installation requires a fixed version');
  }
  return {
    status: reasons.length ? 'blocked' : 'ready', mode: config.mode, reasons,
    ...(typeof config.instructions === 'string' ? { instructions: config.instructions } : {}),
    ...(publicURL(config.documentation_url) ? { documentation_url: config.documentation_url } : {}),
    ...(publicURL(config.package_url) ? { package_url: config.package_url } : {}),
    ...(typeof config.version === 'string' && !placeholder(config.version) ? { version: config.version } : {}),
    host_verification_required: true
  };
}

function resolveSetupGuide(set, name) {
  const matches = (set?.spec?.skills || []).filter(s => s.name === name);
  const guide = matches.length === 1 ? matches[0] : undefined;
  const files = (guide?.files || []).filter(f => f.name === 'SKILL.md');
  if (!guide || guide.metadata?.role !== 'workspace_setup_guide' || guide.metadata?.delivery !== 'inline_instructions' || files.length !== 1 || !files[0].content?.trim()) {
    return { status: 'blocked', reasons: ['Missing or ambiguous inline tool setup guide'] };
  }
  const metadata = guide.metadata;
  const platformReady = metadata.platform_status === 'configured' && publicURL(metadata.platform_url) &&
    typeof metadata.installation_prompt === 'string' && !!metadata.installation_prompt.trim() && !placeholder([metadata.platform_name, metadata.installation_prompt]);
  return {
    status: 'ready', name: guide.name,
    skill_id: `${set.domain}@runbook_set@${set.name}@skills@${guide.name}`,
    delivery: 'inline_instructions', instructions: files[0].content,
    platform_name: metadata.platform_name,
    platform_url: platformReady ? metadata.platform_url : undefined,
    installation_prompt: metadata.installation_prompt,
    platform_status: platformReady ? 'ready' : 'blocked',
    reasons: platformReady ? [] : ['Tool platform URL or installation prompt remains unconfigured or placeholder'],
    host_installation_required: false
  };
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
  if (sources.length !== 1 || !['代码仓', 'code_repository'].includes(sources[0].source_kind)) reasons.push('Missing or ambiguous repository source');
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
    const result = { resource_id: resource.resource_id, operation: b.operation, access_mode: mode, runbook_ref: ref, entry_ref: entry, selection_parameters: b.selection_parameters || {} };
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
      if (declaration.metadata?.role === 'workspace_setup_guide') reasons.push('Tool setup guide cannot be a resource access target');
      if (declaration.metadata?.binding_status !== 'configured' || declaration.metadata?.executable !== 'true') reasons.push('Skill declaration is not configured for host execution');
      result.setup_guide = resolveSetupGuide(set, declaration.metadata?.setup_guide_ref);
      result.installation = resolveInstallation(declaration, 'skill');
    }
    if (entry.section === 'toolkits' && declaration) {
      const tools = (declaration.tools || []).filter(t => t.name === entry.tool_name);
      if (declaration.toolkit_type !== 'mcp') reasons.push('This resolver supports only MCP Toolkit bindings');
      if (tools.length !== 1) reasons.push('Missing or ambiguous tool reference');
      result.mcp_server_ref = declaration.properties?.host_binding_ref;
      result.mcp_tool_name = entry.tool_name;
      result.connection = resolveMcpConnection(declaration);
      reasons.push(...result.connection.reasons);
      result.installation = resolveInstallation(declaration, 'mcp', result.connection);
      result.setup_guide = resolveSetupGuide(set, declaration.properties?.setup_guide_ref);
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

module.exports = { resolveAccess, resolveMcpConnection, resolveInstallation, resolveSetupGuide, placeholder };
if (require.main === module) {
  try {
    const file = process.argv[2];
    assert(file, 'Usage: node resolve-access.cjs input.json');
    const input = JSON.parse(fs.readFileSync(file, 'utf8'));
    console.log(JSON.stringify(resolveAccess(input.resource, input.models?.elements || input.models, input.operation, input.repository_sources || [], input.host_local_bindings || {}), null, 2));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
