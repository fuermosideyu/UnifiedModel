const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { isDeepStrictEqual: equal } = require('node:util');
const { catalog, previous, sourceMigration, typeNames, key, nativeID, properties, buildModels, buildEntities, buildRelations, resolveAccess, managedBy } = require('./catalog.cjs');
const root = __dirname;
const base = (process.env.UMODEL_ADDR || 'http://localhost:8080').replace(/\/$/, '');
const ws = encodeURIComponent(catalog.workspace.id);
const output = path.resolve(root, '../../.run/knowledge-map');
const retired = previous.elements.filter(m => ['runbook_set', 'runbook_link'].includes(m.kind) || sourceMigration.retired_model_names.includes(m.name));
const retiredGraph = JSON.parse(fs.readFileSync(path.join(root, 'migration/retired-graph.json'), 'utf8'));
const relationKey = r => [r.__src_domain__, r.__src_entity_type__, r.__src_entity_id__, r.__dest_domain__, r.__dest_entity_type__, r.__dest_entity_id__, r.__relation_type__].join('/');
const semanticRecord = row => Object.fromEntries(Object.entries(row).filter(([name]) => !['__method__', '__first_observed_time__', '__last_observed_time__', '__keep_alive_seconds__'].includes(name)));
const modelRows = result => result.data.data.map(row => Object.fromEntries(result.data.header.map((h, i) => [h, row[i]])));
const save = (file, data) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n'); };
const decode = (actual, expected) => {
  if (expected !== null && typeof expected === 'object' && typeof actual === 'string') { try { return JSON.parse(actual); } catch {} }
  return actual;
};
const sameValue = (a, b) => equal(a, b) || (a == null && b == null);
const isLegacySource = (row, mapping) => row.__domain__ === catalog.domain && row.__entity_type__ === mapping.from_entity_type && row.__entity_id__ === mapping.from_entity_id;
function planSourceMigration(state) {
  assert.equal(sourceMigration.workspace, catalog.workspace.id);
  assert.equal(sourceMigration.managed_by, managedBy);
  const legacyTypes = new Set(retired.filter(m => m.kind === 'entity_set').map(m => m.name));
  const entities = [], relations = [];
  for (const row of state.entities.filter(e => e.__domain__ === catalog.domain && legacyTypes.has(e.__entity_type__))) {
    if (retiredGraph.entities.some(e => e.__entity_id__ === row.__entity_id__ && e.__entity_type__ === row.__entity_type__)) continue;
    const mapping = sourceMigration.entities.find(m => isLegacySource(row, m));
    assert(mapping && mapping.resource_id === row.resource_id, 'Unmapped entity in retiring type: ' + row.__entity_type__ + '/' + row.__entity_id__);
    assert.equal(row.managed_by, managedBy, 'Source migration has another owner');
    entities.push(row);
  }
  const desired = buildRelations();
  for (const row of state.relations) {
    const updated = { ...row };
    let changed = false;
    for (const end of ['src', 'dest']) {
      const mapping = sourceMigration.entities.find(m => row[`__${end}_domain__`] === catalog.domain && row[`__${end}_entity_type__`] === m.from_entity_type && row[`__${end}_entity_id__`] === m.from_entity_id);
      if (!mapping) continue;
      const node = catalog.nodes.find(n => n.resource_id === mapping.resource_id);
      updated[`__${end}_entity_type__`] = typeNames[node.node_type];
      updated[`__${end}_entity_id__`] = nativeID(node);
      changed = true;
    }
    if (!changed) continue;
    assert.equal(row.managed_by, managedBy, 'Source relation has another owner');
    const target = desired.find(r => relationKey(r) === relationKey(updated));
    assert(target, 'Source has an unreviewed relation: ' + relationKey(row));
    for (const [name, value] of Object.entries(semanticRecord(target))) assert(sameValue(decode(updated[name], value), value), 'Source relation drift: ' + name);
    relations.push(row);
  }
  return { entities, relations };
}
async function request(method, endpoint, body, allow404 = false) {
  const response = await fetch(base + endpoint, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(20000) });
  const raw = await response.text();
  if (response.status === 404 && allow404) return null;
  let value; try { value = JSON.parse(raw); } catch { throw new Error(`${method} ${endpoint}: ${response.status}\n${raw}`); }
  if (!response.ok || value.success === false) throw new Error(`${method} ${endpoint}: ${response.status}\n${raw}`);
  return value;
}
async function query(query, extra = {}) { return request('POST', `/api/v1/query/${ws}/execute`, { query, ...extra }); }
async function snapshot() {
  const [models, entities, relations] = await Promise.all(['.umodel', '.entity', '.topo'].map(async source => modelRows(await query(source + ' | limit 1000'))));
  for (const rows of [models, entities, relations]) assert(rows.length < 1000, 'Snapshot may be truncated; implement pagination before applying');
  return { models, entities, relations };
}
function planGraphRetirement(state) {
  assert.equal(retiredGraph.workspace, catalog.workspace.id, 'Retirement workspace mismatch');
  assert.equal(retiredGraph.managed_by, managedBy, 'Retirement owner mismatch');
  const desiredIDs = new Set(catalog.nodes.map(nativeID));
  const desiredRelations = new Set(buildRelations().map(relationKey));
  const retiringIDs = new Set(retiredGraph.entities.map(e => e.__entity_id__));
  const approvedRelations = new Set(retiredGraph.relations.map(relationKey));
  const entities = [], relations = [];
  for (const expected of retiredGraph.entities) {
    assert(!desiredIDs.has(expected.__entity_id__), 'Cannot retire a current catalog resource');
    const actual = state.entities.find(e => e.__entity_id__ === expected.__entity_id__);
    if (!actual) continue;
    assert.equal(actual.managed_by, managedBy, 'Retiring resource has another owner');
    assert(equal(semanticRecord(actual), semanticRecord(expected)), 'Retiring resource drift: ' + expected.resource_id);
    entities.push(actual);
  }
  for (const expected of retiredGraph.relations) {
    assert(!desiredRelations.has(relationKey(expected)), 'Cannot retire a current catalog relation');
    const actual = state.relations.find(r => relationKey(r) === relationKey(expected));
    if (!actual) continue;
    assert.equal(actual.managed_by, managedBy, 'Retiring relation has another owner');
    assert(equal(semanticRecord(actual), semanticRecord(expected)), 'Retiring relation drift: ' + relationKey(expected));
    relations.push(actual);
  }
  for (const relation of state.relations) if (retiringIDs.has(relation.__src_entity_id__) || retiringIDs.has(relation.__dest_entity_id__)) {
    assert(approvedRelations.has(relationKey(relation)), 'Retiring resource has an unreviewed relation');
  }
  return { entities, relations };
}
function preflight(state, expected, published) {
  planSourceMigration(state);
  if (published) {
    assert.equal(published.workspace, catalog.workspace.id, 'Published manifest workspace mismatch');
    assert.equal(published.managed_by, managedBy, 'Published manifest owner mismatch');
  }
  const allowed = new Map([...previous.elements, ...(published?.models || [])].map(m => [key(m), m]));
  const targets = new Map(expected.elements.map(m => [key(m), m]));
  const retiredKeys = new Set(retired.map(key));
  for (const actual of state.models) {
    const before = allowed.get(key(actual)), target = targets.get(key(actual));
    if (before || target) assert((before && equal(actual.spec, before.spec)) || (target && equal(actual.spec, target.spec)), 'Model drift: ' + key(actual));
    if (!retiredKeys.has(key(actual))) for (const ref of [actual.spec?.src, actual.spec?.dest]) if (ref) assert(!retiredKeys.has(key(ref)), 'Another model still references a retiring definition: ' + key(actual));
  }
  for (const n of catalog.nodes) {
    const mapping = sourceMigration.entities.find(m => m.resource_id === n.resource_id);
    const candidates = state.entities.filter(e => e.__entity_id__ === nativeID(n) || (mapping && isLegacySource(e, mapping)));
    const duplicates = state.entities.filter(e => e.resource_id === n.resource_id && !candidates.includes(e));
    assert(!duplicates.length, 'Resource ID collision: ' + n.resource_id);
    for (const existing of candidates) {
    assert.equal(existing.managed_by, managedBy, 'Unmanaged resource collision');
    assert.equal(existing.__domain__, catalog.domain);
    const legacy = mapping && isLegacySource(existing, mapping);
    if (!legacy) assert.equal(existing.__entity_type__, typeNames[n.node_type], 'Resource type collision');
    const last = published?.resources?.find(r => r.resource_id === n.resource_id);
    for (const [name, expectedValue] of Object.entries(properties(n))) {
      if (name === 'catalog_updated_at') continue;
      if (!last && (name.startsWith('access_') || name === 'repository_url')) continue;
      const actualValue = decode(existing[name], expectedValue);
      if (!last && legacy && name === 'source_kind' && sameValue(actualValue, mapping.from_source_kind)) continue;
      assert(sameValue(actualValue, expectedValue) || (last && sameValue(actualValue, last[name])), 'Resource drift: ' + n.resource_id + '.' + name);
    }
    if (n.repository_url) assert(!existing.repository_url || existing.repository_url === n.repository_url || (last && existing.repository_url === last.repository_url), 'Preserve a changed repository URL');
    }
    if (candidates.length > 1) {
      const known = properties(n), legacy = candidates.find(e => mapping && isLegacySource(e, mapping)), current = candidates.find(e => e.__entity_id__ === nativeID(n));
      for (const [name, value] of Object.entries(legacy || {})) if (!name.startsWith('__') && !(name in known) && value != null && current?.[name] != null) assert(sameValue(value, current[name]), 'Source migration extension drift: ' + n.resource_id + '.' + name);
    }
  }
}
async function checkedWrite(method, endpoint, payload, count) {
  const result = await request(method, endpoint, payload);
  assert.equal(result.failed, 0, JSON.stringify(result));
  assert.equal(result.accepted, count, JSON.stringify(result));
  return count;
}
function entityCallRows(result) {
  const outer = modelRows(result);
  const header = outer[0]?.header, data = outer[0]?.data;
  assert(Array.isArray(header) && Array.isArray(data), 'Unexpected entity-call envelope');
  return data.map(row => Object.fromEntries(header.map((h, i) => [typeof h === 'string' ? h : h.name, (row.values || row)[i]])));
}
async function verify(expected, allowLegacy = false) {
  const state = await snapshot();
  for (const item of expected.elements) {
    const actual = state.models.find(m => key(m) === key(item));
    assert(actual && equal(actual.spec, item.spec), 'Model read-back mismatch: ' + key(item));
  }
  if (!allowLegacy) for (const old of retired) assert(!state.models.some(m => key(m) === key(old)), 'Legacy model remains: ' + key(old));
  if (!allowLegacy) {
    for (const mapping of sourceMigration.entities) assert(!state.entities.some(e => isLegacySource(e, mapping)), 'Legacy source remains: ' + mapping.resource_id);
    for (const old of retiredGraph.entities) assert(!state.entities.some(e => e.__entity_id__ === old.__entity_id__), 'Retired resource remains: ' + old.resource_id);
    for (const old of retiredGraph.relations) assert(!state.relations.some(r => relationKey(r) === relationKey(old)), 'Retired relation remains');
    assert.equal(state.entities.filter(e => e.managed_by === managedBy && e.__domain__ === catalog.domain).length, catalog.nodes.length, 'Catalog entity count mismatch');
    assert.equal(state.relations.filter(r => r.managed_by === managedBy).length, catalog.relations.length, 'Catalog relation count mismatch');
  }
  const access = [];
  for (const node of catalog.nodes) {
    const actual = state.entities.find(e => e.__entity_id__ === nativeID(node));
    assert(actual, 'Missing resource: ' + node.resource_id);
    for (const [k, v] of Object.entries(properties(node))) assert(equal(decode(actual[k], v), v), 'Resource read-back mismatch: ' + node.resource_id + '.' + k);
    if (['knowledge_base', 'knowledge_source'].includes(node.node_type)) {
      const resource = { ...actual, access_bindings: decode(actual.access_bindings, []) };
      const decisions = resolveAccess(resource, state.models, undefined, state.entities.filter(e => e.__domain__ === catalog.domain && e.__entity_type__ === '知识来源'));
      access.push(...decisions);
      for (const decision of decisions.filter(d => d.skill_id)) {
        const result = await query(`.entity_set with(domain='${catalog.domain}', name='${typeNames[node.node_type]}') | entity-call list_skills(${JSON.stringify([decision.skill_id])}, true)`, { entity_data: { header: ['resource_id'], data: [[node.resource_id]] } });
        const rows = entityCallRows(result);
        assert.equal(rows.length, 1, 'Native Skill ID selection must return exactly one entry');
        assert.equal(rows[0].skill_id, decision.skill_id, 'Wrong native Skill selected');
      }
    }
  }
  for (const expectedRelation of buildRelations()) {
    const actual = state.relations.find(r => r.__src_entity_id__ === expectedRelation.__src_entity_id__ && r.__dest_entity_id__ === expectedRelation.__dest_entity_id__ && r.__relation_type__ === expectedRelation.__relation_type__);
    assert(actual, 'Missing resource relation');
    for (const [k, v] of Object.entries(expectedRelation).filter(([k]) => !['__method__', '__first_observed_time__', '__last_observed_time__', '__keep_alive_seconds__'].includes(k))) assert(equal(decode(actual[k], v), v), 'Relation read-back mismatch: ' + k);
  }
  const queryChecks = [];
  if (!allowLegacy) for (const example of JSON.parse(fs.readFileSync(path.join(root, 'queries.json'), 'utf8'))) {
    const result = await query(example.query, example.entity_data ? { entity_data: example.entity_data } : {});
    const rows = example.entity_call ? entityCallRows(result) : modelRows(result);
    assert.equal(rows.length, example.expected_rows, 'Query example failed: ' + example.name);
    if (example.expected_skill_name) {
      const declaration = catalog.runbook.spec.skills.find(s => s.name === example.expected_skill_name);
      assert.equal(rows[0].skill_name, declaration.name, 'Wrong setup guide discovered');
      assert(equal(decode(rows[0].files, []), declaration.files), 'Inline setup instructions were not returned intact');
      assert(equal(decode(rows[0].metadata, {}), declaration.metadata), 'Setup platform metadata mismatch');
    }
    queryChecks.push({ name: example.name, rows: rows.length });
  }
  const report = { checked_at: new Date().toISOString(), workspace: catalog.workspace.id, provider: (await request('GET', '/healthz')).graphstore?.provider, model_count: state.models.filter(m => expected.elements.some(e => key(e) === key(m))).length, runbook_sets: expected.elements.filter(m => m.kind === 'runbook_set').length, runbook_links: expected.elements.filter(m => m.kind === 'runbook_link').length, resource_count: catalog.nodes.length, relation_count: catalog.relations.length, query_checks: queryChecks, access, external_calls_executed: false, host_installation_verified: false };
  if (!allowLegacy) {
    save(path.join(output, 'verification.json'), report);
    save(path.join(output, 'last-applied.json'), { workspace: catalog.workspace.id, managed_by: managedBy, models: expected.elements, resources: catalog.nodes.map(properties) });
  }
  return report;
}
async function main(mode) {
  const expected = buildModels();
  if (mode === 'build') {
    save(path.join(root, 'model.json'), expected);
    save(path.join(root, '../../skills/test-knowledge-orchestrator/references/access-bindings.example.json'), { schema_version: 5, generated_from: 'examples/knowledge-map/catalog.json', workspace: catalog.workspace.id, domain: catalog.domain, description: 'Generated review data; not native import payload or active host configuration. Placeholder declarations must not execute.', runbook: catalog.runbook, resources: catalog.nodes.filter(n => n.access_bindings).map(n => ({ resource_id: n.resource_id, __domain__: catalog.domain, __entity_type__: typeNames[n.node_type], access_mode: n.access_mode, ...(n.content_relative_path ? { content_relative_path: n.content_relative_path } : {}), access_bindings: n.access_bindings })), repository_sources: catalog.nodes.filter(n => n.repository_url).map(n => ({ resource_id: n.resource_id, source_kind: n.source_kind, repository_url: n.repository_url, repository_url_status: n.repository_url_status, executable: false })) });
    return { model_count: expected.elements.length, generated: ['model.json', 'access-bindings.example.json'] };
  }
  if (mode === 'verify') return verify(expected);
  assert(['validate', 'apply'].includes(mode), 'Usage: node workspace.cjs build|validate|apply|verify');
  const validation = await request('POST', `/api/v1/umodel/${ws}/validate`, expected);
  assert.equal(validation.valid, true, JSON.stringify(validation));
  if (mode === 'validate') return validation;
  let workspace = await request('GET', `/api/v1/workspaces/${ws}`, undefined, true);
  if (workspace) assert.equal(workspace.labels?.catalog_id, managedBy, 'Workspace is not owned by this catalog');
  else workspace = await request('POST', '/api/v1/workspaces', catalog.workspace);
  const before = await snapshot();
  const manifestFile = path.join(output, 'last-applied.json');
  const published = fs.existsSync(manifestFile) ? JSON.parse(fs.readFileSync(manifestFile, 'utf8')) : undefined;
  preflight(before, expected, published);
  const retiringGraph = planGraphRetirement(before);
  const sourceMove = planSourceMigration(before);
  save(path.join(output, 'snapshots', Date.now() + '.json'), { workspace, ...before });
  let writes = 0;
  const models = expected.elements.filter(m => !before.models.some(x => key(x) === key(m) && equal(x.spec, m.spec)));
  if (models.length) writes += await checkedWrite('POST', `/api/v1/umodel/${ws}/elements`, { elements: models }, models.length);
  const entities = buildEntities(before.entities).filter(e => {
    const prior = before.entities.find(x => x.__entity_id__ === e.__entity_id__);
    return !prior || Object.entries(properties(catalog.nodes.find(n => nativeID(n) === e.__entity_id__))).some(([k, v]) => !equal(decode(prior[k], v), v));
  });
  if (entities.length) writes += await checkedWrite('POST', `/api/v1/entitystore/${ws}/entities:write`, { entities, partial_success: false }, entities.length);
  const relations = buildRelations(before.relations).filter(r => !before.relations.some(x => relationKey(x) === relationKey(r)));
  if (relations.length) writes += await checkedWrite('POST', `/api/v1/entitystore/${ws}/relations:write`, { relations, partial_success: false }, relations.length);
  // Do not retire old definitions until their replacement and native Skill selections read back correctly.
  await verify(expected, true);
  // Retire reviewed records only after replacement sources and edges read back correctly.
  for (const kind of ['relations', 'entities']) {
    const rows = [...retiringGraph[kind], ...sourceMove[kind]];
    if (rows.length) writes += await checkedWrite('POST', `/api/v1/entitystore/${ws}/${kind}:write`, { [kind]: rows.map(row => ({ ...row, __method__: 'Delete', __last_observed_time__: Math.floor(Date.now() / 1000) })), partial_success: false }, rows.length);
  }
  for (const kind of ['runbook_link', 'entity_set_link', 'runbook_set', 'entity_set']) {
    const ids = retired.filter(m => m.kind === kind && before.models.some(x => key(x) === key(m))).map(key);
    if (ids.length) writes += await checkedWrite('DELETE', `/api/v1/umodel/${ws}/elements`, { ids }, ids.length);
  }
  const report = await verify(expected);
  const after = await snapshot();
  for (const expectedEntity of buildEntities(before.entities).filter(e => sourceMove.entities.some(old => old.resource_id === e.resource_id))) {
    const actual = after.entities.find(e => e.__entity_id__ === expectedEntity.__entity_id__);
    for (const [name, value] of Object.entries(semanticRecord(expectedEntity))) assert(sameValue(decode(actual[name], value), value), 'Migrated source field lost: ' + name);
  }
  for (const expectedRelation of buildRelations(before.relations)) {
    const actual = after.relations.find(r => relationKey(r) === relationKey(expectedRelation));
    for (const [name, value] of Object.entries(semanticRecord(expectedRelation))) assert(sameValue(decode(actual[name], value), value), 'Migrated relation field lost: ' + name);
  }
  for (const old of before.models.filter(m => !previous.elements.some(p => key(p) === key(m)) && !expected.elements.some(p => key(p) === key(m)))) assert(after.models.some(m => key(m) === key(old) && equal(m, old)), 'Unrelated model changed');
  for (const old of before.entities.filter(e => !catalog.nodes.some(n => nativeID(n) === e.__entity_id__) && !retiringGraph.entities.some(r => r.__entity_id__ === e.__entity_id__) && !sourceMove.entities.some(r => r.__entity_id__ === e.__entity_id__))) assert(after.entities.some(e => equal(e, old)), 'Unrelated entity changed');
  for (const old of before.relations.filter(r => ![...retiringGraph.relations, ...sourceMove.relations].some(x => relationKey(x) === relationKey(r)))) assert(after.relations.some(r => equal(r, old)), 'Existing relation changed');
  return { ...report, mutation_count: writes, migrated_source_count: sourceMove.entities.length, migrated_source_relation_count: sourceMove.relations.length, retired_resource_count: retiringGraph.entities.length, retired_relation_count: retiringGraph.relations.length, preserved_existing_relations: before.relations.length - retiringGraph.relations.length - sourceMove.relations.length };
}
module.exports = { preflight, planGraphRetirement, planSourceMigration, main };
if (require.main === module) main(process.argv[2]).then(value => console.log(JSON.stringify(value, null, 2))).catch(async error => {
  // A failed write can be partial. Capture current state, but never replay mutations automatically.
  const failure = { message: error.message, stack: error.stack };
  if (process.argv[2] === 'apply') { try { failure.current_state = await snapshot(); } catch (readError) { failure.read_error = readError.message; } }
  save(path.join(output, 'last-error.json'), failure);
  console.error(error.stack); process.exitCode = 1;
});
