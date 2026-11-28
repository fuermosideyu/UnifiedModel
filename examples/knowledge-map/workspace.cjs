const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { isDeepStrictEqual: equal } = require('node:util');
const { catalog, previous, key, nativeID, properties, buildModels, buildEntities, buildRelations, resolveAccess, managedBy } = require('./catalog.cjs');
const root = __dirname;
const base = (process.env.UMODEL_ADDR || 'http://localhost:8080').replace(/\/$/, '');
const ws = encodeURIComponent(catalog.workspace.id);
const output = path.resolve(root, '../../.run/knowledge-map');
const retired = previous.elements.filter(m => ['runbook_set', 'runbook_link'].includes(m.kind));
const retiredGraph = JSON.parse(fs.readFileSync(path.join(root, 'migration/retired-graph.json'), 'utf8'));
const relationKey = r => [r.__src_domain__, r.__src_entity_type__, r.__src_entity_id__, r.__dest_domain__, r.__dest_entity_type__, r.__dest_entity_id__, r.__relation_type__].join('/');
const semanticRecord = row => Object.fromEntries(Object.entries(row).filter(([name]) => !['__method__', '__first_observed_time__', '__last_observed_time__', '__keep_alive_seconds__'].includes(name)));
const modelRows = result => result.data.data.map(row => Object.fromEntries(result.data.header.map((h, i) => [h, row[i]])));
const save = (file, data) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n'); };
const decode = (actual, expected) => {
  if (expected !== null && typeof expected === 'object' && typeof actual === 'string') { try { return JSON.parse(actual); } catch {} }
  return actual;
};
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
    const existing = state.entities.find(e => e.__entity_id__ === nativeID(n));
    const duplicates = state.entities.filter(e => e.resource_id === n.resource_id && e.__entity_id__ !== nativeID(n));
    assert(!duplicates.length, 'Resource ID collision: ' + n.resource_id);
    if (!existing) continue;
    assert.equal(existing.managed_by, managedBy, 'Unmanaged resource collision');
    assert.equal(existing.__domain__, catalog.domain);
    const last = published?.resources?.find(r => r.resource_id === n.resource_id);
    for (const [name, expectedValue] of Object.entries(properties(n))) {
      if (name === 'catalog_updated_at') continue;
      if (!last && (name.startsWith('access_') || name === 'repository_url')) continue;
      const actualValue = decode(existing[name], expectedValue);
      assert(equal(actualValue, expectedValue) || (last && equal(actualValue, last[name])), 'Resource drift: ' + n.resource_id + '.' + name);
    }
    if (n.repository_url) assert(!existing.repository_url || existing.repository_url === n.repository_url || (last && existing.repository_url === last.repository_url), 'Preserve a changed repository URL');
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
    if (node.node_type === 'knowledge_base') {
      const resource = { ...actual, access_bindings: decode(actual.access_bindings, []) };
      const decisions = resolveAccess(resource, state.models, undefined, state.entities);
      access.push(...decisions);
      for (const decision of decisions.filter(d => d.skill_id)) {
        const result = await query(`.entity_set with(domain='${catalog.domain}', name='知识库') | entity-call list_skills(${JSON.stringify([decision.skill_id])}, true)`, { entity_data: { header: ['resource_id'], data: [[node.resource_id]] } });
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
    queryChecks.push({ name: example.name, rows: rows.length });
  }
  const report = { checked_at: new Date().toISOString(), workspace: catalog.workspace.id, provider: (await request('GET', '/healthz')).graphstore?.provider, model_count: state.models.filter(m => expected.elements.some(e => key(e) === key(m))).length, runbook_sets: 1, runbook_links: 1, resource_count: catalog.nodes.length, relation_count: catalog.relations.length, query_checks: queryChecks, access, external_calls_executed: false, host_installation_verified: false };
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
    save(path.join(root, '../../skills/test-knowledge-orchestrator/references/access-bindings.example.json'), { schema_version: 3, generated_from: 'examples/knowledge-map/catalog.json', workspace: catalog.workspace.id, domain: catalog.domain, description: 'Generated review data; not native import payload or active host configuration. Placeholder declarations must not execute.', runbook: catalog.runbook, resources: catalog.nodes.filter(n => n.access_bindings).map(n => ({ resource_id: n.resource_id, access_mode: n.access_mode, ...(n.content_relative_path ? { content_relative_path: n.content_relative_path } : {}), access_bindings: n.access_bindings })), repository_sources: catalog.nodes.filter(n => n.repository_url).map(n => ({ resource_id: n.resource_id, source_kind: n.source_kind, repository_url: n.repository_url, repository_url_status: n.repository_url_status, executable: false })) });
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
  save(path.join(output, 'snapshots', Date.now() + '.json'), { workspace, ...before });
  let writes = 0;
  const models = expected.elements.filter(m => !before.models.some(x => key(x) === key(m) && equal(x.spec, m.spec)));
  if (models.length) writes += await checkedWrite('POST', `/api/v1/umodel/${ws}/elements`, { elements: models }, models.length);
  const entities = buildEntities(before.entities).filter(e => {
    const prior = before.entities.find(x => x.__entity_id__ === e.__entity_id__);
    return !prior || Object.entries(properties(catalog.nodes.find(n => nativeID(n) === e.__entity_id__))).some(([k, v]) => !equal(decode(prior[k], v), v));
  });
  if (entities.length) writes += await checkedWrite('POST', `/api/v1/entitystore/${ws}/entities:write`, { entities, partial_success: false }, entities.length);
  const relations = buildRelations().filter(r => !before.relations.some(x => x.__src_entity_id__ === r.__src_entity_id__ && x.__dest_entity_id__ === r.__dest_entity_id__ && x.__relation_type__ === r.__relation_type__));
  if (relations.length) writes += await checkedWrite('POST', `/api/v1/entitystore/${ws}/relations:write`, { relations, partial_success: false }, relations.length);
  // Do not retire old definitions until their replacement and native Skill selections read back correctly.
  await verify(expected, true);
  // Delete only the reviewed source/topic records, removing their reviewed edges first.
  for (const kind of ['relations', 'entities']) {
    const rows = retiringGraph[kind];
    if (rows.length) writes += await checkedWrite('POST', `/api/v1/entitystore/${ws}/${kind}:write`, { [kind]: rows.map(row => ({ ...row, __method__: 'Delete', __last_observed_time__: Math.floor(Date.now() / 1000) })), partial_success: false }, rows.length);
  }
  for (const kind of ['runbook_link', 'runbook_set']) {
    const ids = retired.filter(m => m.kind === kind && before.models.some(x => key(x) === key(m))).map(key);
    if (ids.length) writes += await checkedWrite('DELETE', `/api/v1/umodel/${ws}/elements`, { ids }, ids.length);
  }
  const report = await verify(expected);
  const after = await snapshot();
  for (const old of before.models.filter(m => !previous.elements.some(p => key(p) === key(m)) && !expected.elements.some(p => key(p) === key(m)))) assert(after.models.some(m => key(m) === key(old) && equal(m, old)), 'Unrelated model changed');
  for (const old of before.entities.filter(e => !catalog.nodes.some(n => nativeID(n) === e.__entity_id__) && !retiringGraph.entities.some(r => r.__entity_id__ === e.__entity_id__))) assert(after.entities.some(e => equal(e, old)), 'Unrelated entity changed');
  for (const old of before.relations.filter(r => !retiringGraph.relations.some(x => relationKey(x) === relationKey(r)))) assert(after.relations.some(r => equal(r, old)), 'Existing relation changed');
  return { ...report, mutation_count: writes, retired_resource_count: retiringGraph.entities.length, retired_relation_count: retiringGraph.relations.length, preserved_existing_relations: before.relations.length - retiringGraph.relations.length };
}
module.exports = { preflight, planGraphRetirement, main };
if (require.main === module) main(process.argv[2]).then(value => console.log(JSON.stringify(value, null, 2))).catch(async error => {
  // A failed write can be partial. Capture current state, but never replay mutations automatically.
  const failure = { message: error.message, stack: error.stack };
  if (process.argv[2] === 'apply') { try { failure.current_state = await snapshot(); } catch (readError) { failure.read_error = readError.message; } }
  save(path.join(output, 'last-error.json'), failure);
  console.error(error.stack); process.exitCode = 1;
});
