const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { resolveAccess, resolveSetupGuide, placeholder } = require('../../skills/test-knowledge-orchestrator/scripts/resolve-access.cjs');
const catalog = JSON.parse(fs.readFileSync(path.join(__dirname, 'catalog.json'), 'utf8'));
const previous = JSON.parse(fs.readFileSync(path.join(__dirname, 'migration/previous-models.json'), 'utf8'));
const sourceMigration = JSON.parse(fs.readFileSync(path.join(__dirname, 'migration/source-unification.json'), 'utf8'));
const typeNames = { knowledge_base: '知识库', knowledge_source: '知识来源', topic: '知识主题' };
const key = m => [m.domain, m.name, m.kind].join('/');
const nativeID = n => crypto.createHash('sha256').update(catalog.workspace.id + '/' + n.node_type + '/' + n.resource_id).digest('hex').slice(0, 32);
const byID = new Map(catalog.nodes.map(n => [n.resource_id, n]));
const managedBy = catalog.workspace.labels.catalog_id;

function properties(n) {
  const { node_type, ...props } = n;
  if (['knowledge_base', 'knowledge_source'].includes(node_type)) {
    const bindings = props.access_bindings || [];
    const declaredBindings = bindings.filter(b => b.runbook_ref);
    // Compatibility navigation summaries contain references, not duplicate capability definitions.
    Object.assign(props, {
      access_guidance_names: [...new Set(declaredBindings.map(b => b.runbook_ref.name))],
      access_guidance: declaredBindings.map(b => ({ name: b.runbook_ref.name, operation: b.operation, entry_ref: b.entry_ref })),
      access_binding_status: !bindings.length ? 'unconfigured' : bindings.every(b => b.binding_status === 'configured' && b.executable) ? 'configured' : 'placeholder',
      access_pending_items: [...new Set(bindings.flatMap(b => b.pending_items || []))]
    });
  }
  return { managed_by: managedBy, evidence_ref: catalog.evidence_ref, catalog_updated_at: catalog.declared_at, ...props };
}

function buildModels() {
  const elements = structuredClone(previous.elements.filter(m => !['runbook_set', 'runbook_link'].includes(m.kind) && !sourceMigration.retired_model_names.includes(m.name)));
  const kb = elements.find(m => m.kind === 'entity_set' && m.name === '知识库');
  if (!kb.spec.fields.some(f => f.name === 'access_bindings')) kb.spec.fields.push({ name: 'access_bindings', type: 'json_array', display_name: { zh_cn: '访问绑定', en_us: 'Access bindings' } });
  const formerSource = previous.elements.find(m => m.kind === 'entity_set' && m.name === '原始资料源');
  const formerSystem = previous.elements.find(m => m.kind === 'entity_set' && m.name === '业务系统');
  const source = structuredClone(formerSource);
  source.name = '知识来源';
  source.version = 'v1.0.0';
  const accessFields = kb.spec.fields.filter(f => f.name.startsWith('access_'));
  source.spec.fields = [...new Map([...source.spec.fields, ...formerSystem.spec.fields, ...accessFields].map(f => [f.name, structuredClone(f)])).values()];
  const relation = (name, type) => ({ kind: 'entity_set_link', domain: catalog.domain, name, version: 'v1.0.0', spec: { src: { domain: catalog.domain, kind: 'entity_set', name: '知识库' }, dest: { domain: catalog.domain, kind: 'entity_set', name: '知识来源' }, entity_link_type: type } });
  elements.push(source, relation('知识库来源于知识来源', '来源于'), relation('知识库存放于知识来源', '存放于'));
  elements.push(structuredClone(catalog.runbook), structuredClone(catalog.runbook_link), structuredClone(catalog.source_runbook_link));
  assert.equal(new Set(elements.map(key)).size, elements.length, 'Duplicate model identity');
  assert.equal(byID.size, catalog.nodes.length, 'Duplicate resource identity');
  for (const n of catalog.nodes) assert(typeNames[n.node_type], 'Unknown catalog node type: ' + n.node_type);
  assert.equal(catalog.runbook.kind, 'runbook_set');
  assert(!catalog.runbook.spec.skills.some(s => s.name === 'test-knowledge-orchestrator'), 'Keep orchestration outside resource declarations');
  assert.equal(resolveSetupGuide(catalog.runbook, 'workspace-tool-setup').status, 'ready', 'Workspace tool setup instructions must be readable without installation');
  const toolkitNames = catalog.runbook.spec.toolkits.map(t => t.name);
  const skillNames = catalog.runbook.spec.skills.map(s => s.name);
  assert.equal(new Set(toolkitNames).size, toolkitNames.length, 'Duplicate Toolkit name');
  assert.equal(new Set(skillNames).size, skillNames.length, 'Duplicate Skill name');
  for (const toolkit of catalog.runbook.spec.toolkits) assert.equal(new Set(toolkit.tools.map(t => t.name)).size, toolkit.tools.length, 'Duplicate tool name');
  for (const node of catalog.nodes.filter(n => ['knowledge_base', 'knowledge_source'].includes(n.node_type))) {
    if (node.node_type === 'knowledge_base') assert(node.access_bindings?.length, 'Knowledge base needs access bindings');
    if (!node.access_bindings?.length) continue;
    const context = { ...properties(node), __domain__: catalog.domain, __entity_type__: typeNames[node.node_type] };
    for (const item of resolveAccess(context, elements, undefined, catalog.nodes)) {
      assert(!item.reasons.some(reason => /Missing or ambiguous|No verified|Unsupported|Orchestrator|Tool setup guide|Invalid repository|does not match|must not select/.test(reason)), node.resource_id + ': ' + item.reasons.join('; '));
      const binding = node.access_bindings.find(b => b.operation === item.operation && (b.access_mode || node.access_mode) === item.access_mode && b.entry_ref?.name === item.entry_ref?.name);
      if (binding.binding_status === 'configured' || binding.executable) assert.equal(item.status, 'ready', 'Configured binding is not executable: ' + item.reasons.join('; '));
    }
  }
  for (const n of catalog.nodes) if (n.repository_url_status === 'configured') assert(!placeholder(n.repository_url), 'Configured repository URL is a placeholder');
  for (const r of catalog.relations) assert(byID.has(r.source) && byID.has(r.target), 'Dangling resource relation');
  return { elements };
}

function buildEntities(existing = []) {
  const now = Math.floor(Date.now() / 1000);
  return catalog.nodes.map(n => {
    const mapping = sourceMigration.entities.find(e => e.resource_id === n.resource_id);
    const legacy = mapping && existing.find(e => e.__domain__ === catalog.domain && e.__entity_type__ === mapping.from_entity_type && e.__entity_id__ === mapping.from_entity_id);
    const current = existing.find(e => e.__entity_id__ === nativeID(n));
    const prior = { ...legacy, ...current };
    return { ...prior, __domain__: catalog.domain, __entity_type__: typeNames[n.node_type], __entity_id__: nativeID(n), __category__: 'entity', __method__: 'Update', __first_observed_time__: Number(prior?.__first_observed_time__) || now, __last_observed_time__: now, __keep_alive_seconds__: 315360000, ...properties(n) };
  });
}

function buildRelations(existing = []) {
  const now = Math.floor(Date.now() / 1000);
  return catalog.relations.map(r => {
    const src = byID.get(r.source), dest = byID.get(r.target);
    const oldSrc = sourceMigration.entities.find(e => e.resource_id === r.source);
    const oldDest = sourceMigration.entities.find(e => e.resource_id === r.target);
    const match = (row, legacy) => row.__src_domain__ === catalog.domain && row.__dest_domain__ === catalog.domain && row.__relation_type__ === r.type && row.__src_entity_id__ === (legacy && oldSrc ? oldSrc.from_entity_id : nativeID(src)) && row.__dest_entity_id__ === (legacy && oldDest ? oldDest.from_entity_id : nativeID(dest)) && row.__src_entity_type__ === (legacy && oldSrc ? oldSrc.from_entity_type : typeNames[src.node_type]) && row.__dest_entity_type__ === (legacy && oldDest ? oldDest.from_entity_type : typeNames[dest.node_type]);
    const prior = { ...existing.find(row => match(row, true)), ...existing.find(row => match(row, false)) };
    // Query Service adds endpoint aliases; they are not native relation properties.
    for (const name of ['src', 'dest', 'relation']) delete prior[name];
    const { source, target, type, ...props } = r;
    return { ...prior, __src_domain__: catalog.domain, __src_entity_type__: typeNames[src.node_type], __src_entity_id__: nativeID(src), __dest_domain__: catalog.domain, __dest_entity_type__: typeNames[dest.node_type], __dest_entity_id__: nativeID(dest), __relation_type__: type, __category__: 'entity_link', __method__: 'Update', __first_observed_time__: Number(prior.__first_observed_time__) || now, __last_observed_time__: now, __keep_alive_seconds__: 315360000, managed_by: managedBy, evidence_ref: catalog.evidence_ref, assertion_status: 'confirmed', assertion_scope: 'user_declared_resource_relationship', verification_status: 'unverified', ...props };
  });
}

module.exports = { catalog, previous, sourceMigration, typeNames, key, nativeID, properties, buildModels, buildEntities, buildRelations, resolveAccess, managedBy };
