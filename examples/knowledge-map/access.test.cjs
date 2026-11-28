const test = require('node:test');
const assert = require('node:assert/strict');
const { catalog, previous, buildModels, buildEntities, buildRelations, properties, resolveAccess } = require('./catalog.cjs');
const { preflight, planGraphRetirement } = require('./workspace.cjs');
const retiredGraph = require('./migration/retired-graph.json');
const clone = value => structuredClone(value);
const find = id => clone(catalog.nodes.find(n => n.resource_id === id));

test('three declared capabilities and repository files keep four resources distinct', () => {
  const models = buildModels().elements;
  assert.equal(models.filter(m => m.kind === 'runbook_set').length, 1);
  assert.equal(models.filter(m => m.kind === 'runbook_link').length, 1);
  const resources = catalog.nodes.filter(n => n.node_type === 'knowledge_base');
  const selected = resources.map(resource => {
    const result = resolveAccess(resource, models, undefined, catalog.nodes);
    assert.equal(result.length, 1);
    assert.equal(result[0].resource_id, resource.resource_id);
    assert.equal(result[0].status, 'blocked');
    assert.deepEqual(result[0].entry_ref, resource.access_bindings[0].entry_ref);
    return result[0].entry_ref?.name || result[0].access_mode;
  });
  assert.equal(new Set(selected).size, 4);
  assert.equal(models.find(m => m.kind === 'runbook_set').spec.skills.length, 1);
  assert.equal(buildEntities().length, 9);
  assert.equal(buildRelations().length, 8);
});
function configuredRepository() {
  const resource = find('kb:testcase-codedoc');
  Object.assign(resource.access_bindings[0], { binding_status: 'configured', executable: true });
  const source = find('source:testcase-repository');
  Object.assign(source, { repository_url: 'https://git.corp.test/testcase.git', repository_url_status: 'configured' });
  return { resource, source };
}
test('repository file access resolves without a Skill or Runbook declaration', () => {
  const { resource, source } = configuredRepository();
  const [result] = resolveAccess(resource, [], '文档检索', [source]);
  assert.equal(result.status, 'ready');
  assert.equal(result.access_mode, 'repository_files');
  assert.equal(result.skill_id, undefined);
  assert.equal(result.entry_ref, undefined);
  assert.equal(result.host_verification_required, true);
  assert.deepEqual(result.selection_parameters, { repository_resource_id: source.resource_id, content_relative_path: 'codedoc/' });
  assert.deepEqual(properties(resource).access_guidance_names, []);
});
test('repository files remain blocked for absent sources and placeholder locations', () => {
  const { resource } = configuredRepository();
  assert.equal(resolveAccess(resource, [], undefined, [])[0].status, 'blocked');
  assert.equal(resolveAccess(resource, [], undefined, [find('source:testcase-repository')])[0].status, 'blocked');
  const { source } = configuredRepository();
  resource.access_bindings[0].executable = false;
  assert.equal(resolveAccess(resource, [], undefined, [source])[0].status, 'blocked');
});
test('repository files reject paths outside the declared scope and mixed access declarations', () => {
  const { resource, source } = configuredRepository();
  for (const invalid of ['../private', '/outside', 'C:\\outside', 'codedoc/../../outside', 'codedoc\\..\\outside', 'other-docs/']) {
    resource.access_bindings[0].selection_parameters.content_relative_path = invalid;
    assert.equal(resolveAccess(resource, [], undefined, [source])[0].status, 'blocked', invalid);
  }
  resource.access_bindings[0].selection_parameters.content_relative_path = 'codedoc/';
  resource.access_bindings[0].entry_ref = { section: 'skills', name: 'test-knowledge-orchestrator' };
  assert.equal(resolveAccess(resource, [], undefined, [source])[0].status, 'blocked');
});
test('host-local bindings stay private and do not bypass explicit placeholders', () => {
  const { resource, source } = configuredRepository();
  Object.assign(source, { repository_url: '', repository_url_status: 'unprovided' });
  const localBindings = { [source.resource_id]: 'D:\\checkouts\\testcase' };
  const [result] = resolveAccess(resource, [], undefined, [source], localBindings);
  assert.equal(result.status, 'ready');
  assert(!JSON.stringify(result).includes(localBindings[source.resource_id]));
  assert.equal(source.local_root, '');
  source.repository_url_status = 'placeholder';
  assert.equal(resolveAccess(resource, [], undefined, [source], localBindings)[0].status, 'blocked');
});
function configuredManual() {
  const resource = find('kb:nv-at-mml');
  const models = clone(buildModels().elements);
  const binding = resource.access_bindings[0];
  Object.assign(binding, { binding_status: 'configured', executable: true, selection_parameters: { collection_id: 'nv-manuals' } });
  binding.entry_ref.name = 'manual-search';
  const skill = models.find(m => m.kind === 'runbook_set').spec.skills[0];
  skill.name = 'manual-search';
  skill.metadata = { binding_status: 'configured', executable: 'true' };
  return { resource, models };
}
test('configured declarations resolve exact native Skill IDs without implying host readiness', () => {
  const { resource, models } = configuredManual();
  const [result] = resolveAccess(resource, models, '检索');
  assert.equal(result.status, 'ready');
  assert.equal(result.skill_id, '知识地图@runbook_set@知识访问指引@skills@manual-search');
  assert.equal(result.host_verification_required, true);
  assert.deepEqual(result.selection_parameters, { collection_id: 'nv-manuals' });
});
test('a placeholder selector stays blocked even after flags claim configured', () => {
  const { resource, models } = configuredManual();
  resource.access_bindings[0].selection_parameters.collection_id = 'example-nv-at-mml-manuals';
  assert.equal(resolveAccess(resource, models)[0].status, 'blocked');
});
test('duplicate operation bindings are blocked instead of offering multiple ready targets', () => {
  const { resource, models } = configuredManual();
  resource.access_bindings.push(clone(resource.access_bindings[0]));
  for (const operation of [undefined, '检索']) {
    const results = resolveAccess(resource, models, operation);
    assert.equal(results.length, 2);
    assert(results.every(r => r.status === 'blocked' && r.reasons.some(x => x.includes('Ambiguous access bindings'))));
  }
  const repository = configuredRepository();
  repository.resource.access_bindings.push(clone(repository.resource.access_bindings[0]));
  assert(resolveAccess(repository.resource, [], '文档检索', [repository.source]).every(r => r.status === 'blocked'));
});
test('distinct operations on the same resource remain independently resolvable', () => {
  const { resource, models } = configuredManual();
  resource.access_bindings.push({ ...clone(resource.access_bindings[0]), operation: '读取原文' });
  assert.equal(resolveAccess(resource, models).length, 2);
  assert(resolveAccess(resource, models).every(r => r.status === 'ready'));
  assert.equal(resolveAccess(resource, models, '检索').length, 1);
});
test('resource modes and entry kinds must agree without an override bypass', () => {
  for (const mode of ['mcp', 'repository_files', 'unknown']) {
    const { resource, models } = configuredManual();
    resource.access_mode = mode;
    assert.equal(resolveAccess(resource, models, '检索')[0].status, 'blocked', mode);
  }
  const { resource, models } = configuredManual();
  resource.access_bindings[0].access_mode = 'mcp';
  assert.equal(resolveAccess(resource, models)[0].status, 'blocked');
  resource.access_mode = 'mcp';
  resource.access_bindings[0].access_mode = 'skill';
  assert.equal(resolveAccess(resource, models)[0].status, 'blocked');
});
test('dangling and ambiguous entries do not fall back to another Skill', () => {
  const { resource, models } = configuredManual();
  resource.access_bindings[0].entry_ref.name = 'missing-skill';
  assert.equal(resolveAccess(resource, models)[0].status, 'blocked');
  resource.access_bindings[0].entry_ref.name = 'manual-search';
  const set = models.find(m => m.kind === 'runbook_set');
  set.spec.skills.push(clone(set.spec.skills[0]));
  assert.equal(resolveAccess(resource, models)[0].status, 'blocked');
});
test('a different resource or unsupported link filter does not grant applicability', () => {
  const { resource, models } = configuredManual();
  const link = models.find(m => m.kind === 'runbook_link');
  link.spec.filter_by_entity = "resource_id = 'kb:another-library'";
  assert.equal(resolveAccess(resource, models)[0].status, 'blocked');
  link.spec.filter_by_entity = 'unrecognized(expression)';
  assert.equal(resolveAccess(resource, models)[0].status, 'blocked');
});
test('shared Skill keeps collection selectors separate for each resource', () => {
  const { resource, models } = configuredManual();
  const second = clone(resource);
  second.resource_id = 'kb:another-manual';
  second.access_bindings[0].selection_parameters.collection_id = 'another-collection';
  const first = resolveAccess(resource, models)[0], other = resolveAccess(second, models)[0];
  assert.equal(first.skill_id, other.skill_id);
  assert.notDeepEqual(first.selection_parameters, other.selection_parameters);
});
test('orchestrator cannot be selected as a resource access Skill', () => {
  const { resource, models } = configuredManual();
  resource.access_bindings[0].entry_ref.name = 'test-knowledge-orchestrator';
  models.find(m => m.kind === 'runbook_set').spec.skills[0].name = 'test-knowledge-orchestrator';
  assert(resolveAccess(resource, models)[0].reasons.some(x => x.includes('Orchestrator')));
});
test('MCP bindings cannot silently select a tool from the other Toolkit', () => {
  const resource = find('kb:non-problem-cases');
  resource.access_bindings[0].entry_ref.tool_name = 'example-query-test-design-graph';
  assert(resolveAccess(resource, buildModels().elements)[0].reasons.some(x => x.includes('tool reference')));
});
test('configured MCP bindings resolve while a Skill resource cannot use a Toolkit', () => {
  const resource = find('kb:non-problem-cases');
  const models = clone(buildModels().elements);
  const binding = resource.access_bindings[0];
  Object.assign(binding, { binding_status: 'configured', executable: true, selection_parameters: { collection_id: 'cases-v1' } });
  Object.assign(binding.entry_ref, { name: 'case-wiki', tool_name: 'search-cases' });
  const toolkit = models.find(m => m.kind === 'runbook_set').spec.toolkits[0];
  toolkit.name = 'case-wiki';
  toolkit.properties = { host_binding_ref: 'case-wiki-mcp', binding_status: 'configured', executable: 'true' };
  toolkit.tools[0].name = 'search-cases';
  toolkit.tools[0].properties = { binding_status: 'configured', executable: 'true' };
  assert.equal(resolveAccess(resource, models, '检索')[0].status, 'ready');
  resource.access_mode = 'skill';
  assert.equal(resolveAccess(resource, models, '检索')[0].status, 'blocked');
});
test('migration rejects a modified legacy definition before writes', () => {
  const state = { models: clone(previous.elements), entities: buildEntities(), relations: buildRelations() };
  preflight(state, buildModels());
  state.models.find(m => m.kind === 'runbook_set').spec.skills = [{ name: 'user-added-skill' }];
  assert.throws(() => preflight(state, buildModels()), /Model drift/);
});
test('migration retains unknown entity properties and refuses foreign owners', () => {
  const entities = buildEntities();
  entities[0].user_note = 'keep';
  assert.equal(buildEntities(entities)[0].user_note, 'keep');
  entities[0].managed_by = 'another-owner';
  assert.throws(() => preflight({ models: clone(previous.elements), entities, relations: [] }, buildModels()), /Unmanaged/);
});

test('later catalog updates use the verified deployment manifest', () => {
  const deployed = buildModels();
  const state = { models: clone(deployed.elements), entities: buildEntities(), relations: buildRelations() };
  const expected = clone(deployed);
  expected.elements.find(m => m.kind === 'runbook_set').spec.skills[0].description.zh_cn = 'New reviewed description';
  const published = { workspace: catalog.workspace.id, managed_by: catalog.workspace.labels.catalog_id, models: deployed.elements, resources: catalog.nodes.map(properties) };
  preflight(state, expected, published);
  state.models.find(m => m.kind === 'runbook_set').spec.skills[0].description.zh_cn = 'Unrecorded live edit';
  assert.throws(() => preflight(state, expected, published), /Model drift/);
});

test('topics follow three testing phases and the manual library remains available', () => {
  assert.deepEqual(catalog.nodes.filter(n => n.node_type === 'topic').map(n => n.display_name).sort(), ['测试设计', '测试开发', '测试执行'].sort());
  assert(!catalog.nodes.some(n => n.resource_id === 'source:local-manuals'));
  assert(catalog.nodes.some(n => n.resource_id === 'kb:nv-at-mml'));
  const mappings = Object.fromEntries(catalog.nodes.filter(n => n.node_type === 'knowledge_base').map(n => [n.resource_id, catalog.relations.filter(r => r.source === n.resource_id && r.type === '覆盖主题').map(r => r.target).sort()]));
  assert.deepEqual(mappings, {
    'kb:non-problem-cases': ['topic:test-execution'],
    'kb:test-design-graph': ['topic:test-design'],
    'kb:testcase-codedoc': ['topic:test-development'],
    'kb:nv-at-mml': ['topic:test-development', 'topic:test-execution']
  });
});

test('graph retirement is explicitly scoped and repeatable', () => {
  const state = { entities: clone(retiredGraph.entities), relations: clone(retiredGraph.relations) };
  const plan = planGraphRetirement(state);
  assert.equal(plan.entities.length, 4);
  assert.equal(plan.relations.length, 4);
  assert.deepEqual(planGraphRetirement({ entities: buildEntities(), relations: buildRelations() }), { entities: [], relations: [] });
});

test('graph retirement rejects changed records and unreviewed attached relations', () => {
  const state = { entities: clone(retiredGraph.entities), relations: clone(retiredGraph.relations) };
  state.entities[0].user_note = 'preserve';
  assert.throws(() => planGraphRetirement(state), /Retiring resource drift/);
  delete state.entities[0].user_note;
  state.relations.push({ ...state.relations[0], __relation_type__: '另有关系', managed_by: 'another-owner' });
  assert.throws(() => planGraphRetirement(state), /unreviewed relation/);
});
