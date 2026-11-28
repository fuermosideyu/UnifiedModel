#!/usr/bin/env node
// Model/fixture verification through the public REST API; no Skill execution.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const root = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
function option(name, fallback) {
  const i = args.indexOf(name);
  if (i < 0) return fallback;
  assert(args[i + 1] && !args[i + 1].startsWith('--'), 'Missing value for ' + name);
  return args[i + 1];
}
const seed = args.includes('--seed');
const offline = args.includes('--offline');
const address = option('--url', 'http://localhost:8080').replace(/\/$/, '');
const workspace = option('--workspace', 'non-problem-analysis');
assert(/^[a-z0-9-]+$/.test(workspace), 'Invalid workspace ID');
const read = name => JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));
const model = read('model.json');
const entities = read('sample-data/entities.json');
const relations = read('sample-data/relations.json');
const manifest = read('sample-data/manifest.json');
const queries = read('queries.json');
const stable = value => JSON.stringify(canonical(value));
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.keys(value).sort().map(k => [k, canonical(value[k])]));
  return value;
}
const fingerprint = createHash('sha256')
  .update(stable({model, entities, relations, queries, manifest})).digest('hex');
const report = {
  fixture_id: manifest.fixture_id, data_origin: 'synthetic',
  generated_at: new Date().toISOString(), workspace, address, fingerprint,
  real_log_reads: false, skill_executed: false, checks: [], queries: [],
};
const record = (name, details = {}) => report.checks.push({name, passed: true, ...details});
const relationKey = r => [r.__src_domain__, r.__src_entity_type__, r.__src_entity_id__,
  r.__relation_type__, r.__dest_domain__, r.__dest_entity_type__, r.__dest_entity_id__].join('|');

const retiredTypes = new Set(['issue','case','root_cause','problem','analysis','attribution','evidence','problem_type','fault_category','phenomenon'].map(n=>'non_problem.'+n));
function verifyRetiredTypesAbsent(state) {
  assert(!state.model.some(e => retiredTypes.has(e.name)
    || retiredTypes.has(e.spec?.src?.name) || retiredTypes.has(e.spec?.dest?.name))
    && !state.entities.some(e => retiredTypes.has(e.__entity_type__))
    && !state.relations.some(r => retiredTypes.has(r.__src_entity_type__)
      || retiredTypes.has(r.__dest_entity_type__)),
  'Retired investigation/attribution/evidence types or dependent records remain; an explicit scoped migration is required. --seed never deletes existing data.');
}

function checkFixtures() {
  verifyRetiredTypesAbsent({model: model.elements, entities, relations});
  assert.equal(manifest.workspace_config?.domain_display_names?.non_problem, '非问题分析');
  const guidance = model.elements.find(e => e.kind === 'runbook_set' && e.name === 'non_problem.analysis.methods');
  assert.equal(guidance?.spec?.display_name?.zh_cn, '非问题分析指引');
  assert.equal(model.elements.length, manifest.model_element_count);
  assert.equal(entities.length, manifest.entity_count);
  assert.equal(relations.length, manifest.relation_count);
  const types = new Map(model.elements.filter(e => e.kind === 'entity_set').map(e => [e.name, e]));
  const ids = new Map(entities.map(e => [e.__entity_id__, e]));
  assert.equal(ids.size, entities.length, 'Duplicate entity ID');
  assert.equal(new Set(relations.map(relationKey)).size, relations.length, 'Duplicate relation');
  const declaredLinks = new Set(model.elements.filter(e => e.kind === 'entity_set_link')
    .map(e => [e.spec.src.name, e.spec.entity_link_type, e.spec.dest.name].join('|')));
  for (const entity of entities) {
    assert.equal(entity.data_origin, 'synthetic');
    assert(/^[0-9a-f]{32}$/.test(entity.__entity_id__), 'Invalid CMS entity ID');
    const type = types.get(entity.__entity_type__);
    assert(type, 'Undeclared entity type');
    for (const key of type.spec.primary_key_fields) assert(entity[key]?.startsWith('SYN-'), 'Expected synthetic business key');
    const declared = new Set(type.spec.fields.map(f => f.name));
    for (const key of Object.keys(entity)) assert(key.startsWith('__') || declared.has(key), 'Undeclared field: ' + key);
  }
  for (const relation of relations) {
    assert.equal(relation.data_origin, 'synthetic');
    const src = ids.get(relation.__src_entity_id__), dest = ids.get(relation.__dest_entity_id__);
    assert(src && dest, 'Dangling relation');
    assert.equal(src.__entity_type__, relation.__src_entity_type__);
    assert.equal(dest.__entity_type__, relation.__dest_entity_type__);
    assert(declaredLinks.has([src.__entity_type__, relation.__relation_type__, dest.__entity_type__].join('|')),
      'Relation not declared by model');
  }
  assert.equal(entities.filter(e=>e.__entity_type__==='non_problem.log_source').length,0,'No log registration fixtures in the resource model');
  assert.equal(new Set(queries.map(q => q.id)).size, queries.length);
  record('local model references and fixture consistency', {
    model_elements: model.elements.length, entities: entities.length, relations: relations.length,
  });
}

async function request(route, body, method = body === undefined ? 'GET' : 'POST', allow404 = false) {
  const response = await fetch(address + route, {
    method, headers: {'content-type': 'application/json'},
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const raw = await response.text();
  let payload;
  try { payload = JSON.parse(raw); } catch { throw new Error(route + ': non-JSON response: ' + raw); }
  if (allow404 && response.status === 404) return null;
  if (!response.ok || payload.success === false)
    throw new Error(route + ' HTTP ' + response.status + ': ' + JSON.stringify(payload));
  return payload;
}
function rows(payload) {
  const table = payload.data?.header ? payload.data : payload;
  assert(Array.isArray(table.header) && Array.isArray(table.data), 'Expected public query table');
  const outer = table.data.map(row => Object.fromEntries(table.header.map((key, i) => [key, row[i]])));
  if (outer.length === 1 && outer[0].responseType === 2) {
    const nested = outer[0];
    assert(Array.isArray(nested.header) && Array.isArray(nested.data), 'Expected method discovery table');
    return nested.data.map(row => Object.fromEntries(nested.header.map((key, i) => [key, row.values[i]])));
  }
  return outer;
}
const query = async requestBody => rows(await request('/api/v1/query/' + workspace + '/execute', requestBody));
function at(object, locator) {
  let value = object;
  for (const part of locator.split('.')) {
    if (typeof value === 'string' && /^[\[{]/.test(value)) value = JSON.parse(value);
    value = value?.[part];
  }
  return value;
}
function verify(actual, expected) {
  if (expected.count !== undefined) assert.equal(actual.length, expected.count);
  if (expected.min_count !== undefined) assert(actual.length >= expected.min_count);
  if (expected.rows) assert.deepEqual(actual.map(stable).sort(), expected.rows.map(stable).sort());
  for (const wanted of expected.contains || [])
    assert(actual.some(row => Object.entries(wanted).every(([key, value]) => stable(at(row, key)) === stable(value))),
      'Missing expected row fragment: ' + JSON.stringify(wanted));
  for (const unwanted of expected.absent || [])
    assert(!actual.some(row => Object.entries(unwanted).every(([key, value]) => stable(at(row, key)) === stable(value))),
      'Unexpected row fragment: ' + JSON.stringify(unwanted));
}
const modelKey = e => [e.kind, e.domain, e.name].join('|');
let beforeWorkspace;

// Add fields and named entries without replacing existing definitions or unrelated metadata.
function mergeDefinition(existing, desired, location) {
  if (existing === undefined) return desired;
  if (Array.isArray(desired)) {
    assert(Array.isArray(existing), 'Model shape conflict: ' + location);
    if (location.endsWith('.ordered_fields')) return [...new Set([...existing, ...desired])];
    if (['.fields', '.skills', '.knowledge'].some(suffix => location.endsWith(suffix))) {
      const result = [...existing];
      for (const item of desired) {
        const index = result.findIndex(old => old.name === item.name);
        if (index < 0) result.push(item);
        else result[index] = mergeDefinition(result[index], item, location + '.' + item.name);
      }
      return result;
    }
  } else if (desired && typeof desired === 'object') {
    assert(existing && typeof existing === 'object' && !Array.isArray(existing), 'Model shape conflict: ' + location);
    const result = {...existing};
    for (const [key, value] of Object.entries(desired))
      result[key] = mergeDefinition(existing[key], value, location + '.' + key);
    return result;
  }
  assert.equal(stable(existing), stable(desired), 'Existing definition conflict: ' + location);
  return existing;
}

async function snapshot() {
  const result = {
    model: await query({query: '.umodel | limit 1000'}),
    entities: await query({query: '.entity | limit 1000'}),
    relations: await query({query: '.topo | limit 1000'}),
  };
  for (const records of Object.values(result)) assert(records.length < 1000, 'Snapshot limit reached; refusing an incomplete update');
  return result;
}

function checkOwnedRecord(actual, expected) {
  assert.equal(actual.data_origin, 'synthetic', 'Fixture ID collides with a non-synthetic record');
  for (const [key, value] of Object.entries(expected))
    assert.equal(stable(actual[key]), stable(value), 'Existing fixture differs at ' + key + '; no overwrite');
}

async function ensureWorkspace() {
  const current = await request('/api/v1/workspaces/' + workspace, undefined, 'GET', true);
  assert(current, 'Target workspace must already exist; this script does not create workspaces');
  assert.equal(current.config?.domain_display_names?.non_problem,
    manifest.workspace_config.domain_display_names.non_problem, 'Workspace domain display name differs; an explicit metadata update is required');
  record('Chinese domain display name', {domain: 'non_problem', display_name: current.config.domain_display_names.non_problem});
  beforeWorkspace = await snapshot();
  verifyRetiredTypesAbsent(beforeWorkspace);
  if (!seed) return;
  assert.equal(workspace, manifest.target_workspace, 'Seed only into the configured existing workspace');
  const merged = new Map(beforeWorkspace.model.map(e => [modelKey(e), e]));
  const changed = [];
  for (const desired of model.elements) {
    const key = modelKey(desired), existing = merged.get(key);
    const next = existing ? mergeDefinition(existing, desired, key) : desired;
    if (!existing || stable(next) !== stable(existing)) changed.push(next);
    merged.set(key, next);
  }
  const pending = {};
  for (const [kind, expected, key] of [['entities', entities, e => e.__entity_id__], ['relations', relations, relationKey]]) {
    const previous = new Map(beforeWorkspace[kind].map(e => [key(e), e]));
    pending[kind] = [];
    for (const record of expected) {
      const actual = previous.get(key(record));
      if (actual) checkOwnedRecord(actual, record);
      else pending[kind].push(record);
    }
  }
  const validation = await request('/api/v1/umodel/' + workspace + '/validate', {elements: [...merged.values()]});
  assert.equal(validation.valid, true, JSON.stringify(validation));
  record('public model validation', {warnings: validation.warnings || []});
  if (changed.length) {
    const result = await request('/api/v1/umodel/' + workspace + '/elements', {elements: changed});
    assert.equal(result.failed, 0, JSON.stringify(result));
    assert.equal(result.accepted, changed.length);
  }
  record('additive model update', {written: changed.length, previous: beforeWorkspace.model.length, resulting: merged.size});
  const discovered = await query({query: ".entity_set with(domain='non_problem', name='non_problem.log_source') | entity-call list_skills()"});
  verify(discovered, {contains: [{skill_name: 'non-problem-analysis', 'metadata.implementation_status': 'implemented'}]});
  record('method discovery before seeding', {existing_entity_count: beforeWorkspace.entities.length, discovered});
  for (const kind of ['entities', 'relations']) {
    const records = pending[kind];
    if (records.length) {
      const payloadHash = createHash('sha256').update(stable(records)).digest('hex');
      const result = await request('/api/v1/entitystore/' + workspace + '/' + kind + ':write', {
        [kind]: records, partial_success: false,
        idempotency_key: manifest.fixture_id + ':' + kind + ':' + payloadHash,
      });
      assert.equal(result.failed, 0, JSON.stringify(result));
      assert.equal(result.accepted, records.length, JSON.stringify(result));
    }
    record('seed ' + kind, {accepted: records.length, existing_preserved: beforeWorkspace[kind].length});
  }
}

async function verifyPreservation() {
  const after = await snapshot();
  verifyRetiredTypesAbsent(after);
  for (const expected of model.elements) {
    const actual = after.model.find(e => modelKey(e) === modelKey(expected));
    assert(actual, 'Missing model element');
    assert.equal(stable(mergeDefinition(actual, expected, modelKey(expected))), stable(actual));
  }
  const targetModelKeys = new Set(model.elements.map(modelKey));
  for (const previous of beforeWorkspace.model) if (!targetModelKeys.has(modelKey(previous)))
    assert.equal(stable(after.model.find(e => modelKey(e) === modelKey(previous))), stable(previous));
  for (const [kind, expected, key] of [['entities', entities, e => e.__entity_id__], ['relations', relations, relationKey]]) {
    const lookup = new Map(after[kind].map(e => [key(e), e]));
    for (const fixture of expected) checkOwnedRecord(lookup.get(key(fixture)) || {}, fixture);
    for (const previous of beforeWorkspace[kind]) {
      const current = lookup.get(key(previous));
      assert(current, 'Existing record was removed');
      for (const [field, value] of Object.entries(previous)) if (value !== null)
        assert.equal(stable(current[field]), stable(value), 'Existing record changed: ' + field);
    }
  }
  record('fixture verification and existing content preservation', {
    fixture_entities: entities.length, fixture_relations: relations.length,
    total_entities: after.entities.length, total_relations: after.relations.length,
    model_elements: after.model.length,
  });
}

try {
  checkFixtures();
  if (!offline) {
    await ensureWorkspace();
    for (const test of queries) {
      const actual = await query(test.request);
      try {
        verify(actual, test.expected);
        report.queries.push({...test, actual, passed: true});
      } catch (error) {
        report.queries.push({...test, actual, passed: false, error: String(error)});
        throw new Error(test.id + ' ' + test.title + ': ' + error);
      }
    }
    await verifyPreservation();
  }
  report.passed = true;
} catch (error) {
  report.passed = false;
  report.error = String(error);
  process.exitCode = 1;
} finally {
  const output = path.resolve(option('--report', path.join(root, 'validation', offline ? 'offline.json' : 'latest.json')));
  fs.mkdirSync(path.dirname(output), {recursive: true});
  fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({
    passed: report.passed, workspace, fixture: manifest.fixture_id,
    queries_passed: report.queries.filter(q => q.passed).length,
    queries_total: queries.length, report: output, error: report.error,
  }, null, 2));
}
