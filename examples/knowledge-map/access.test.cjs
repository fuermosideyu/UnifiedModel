const test = require('node:test');
const assert = require('node:assert/strict');
const { catalog, previous, sourceMigration, nativeID, buildModels, buildEntities, buildRelations, properties, resolveAccess } = require('./catalog.cjs');
const { preflight, planGraphRetirement, planSourceMigration } = require('./workspace.cjs');
const { resolveMcpConnection, resolveInstallation, resolveSetupGuide } = require('../../skills/test-knowledge-orchestrator/scripts/resolve-access.cjs');
const retiredGraph = require('./migration/retired-graph.json');
const clone = value => structuredClone(value);
const find = id => clone(catalog.nodes.find(n => n.resource_id === id));

test('shared capabilities and setup instructions keep four knowledge resources distinct', () => {
  const models = buildModels().elements;
  assert.equal(models.filter(m => m.kind === 'runbook_set').length, 1);
  assert.equal(models.filter(m => m.kind === 'runbook_link').length, 2);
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
  const spec = models.find(m => m.kind === 'runbook_set').spec;
  assert.equal(spec.skills.length, 2);
  assert.equal(spec.skills.filter(s => s.metadata?.role !== 'workspace_setup_guide').length, 1);
  assert.equal(spec.toolkits.length, 3);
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
  skill.metadata = { binding_status: 'configured', executable: 'true', setup_guide_ref: 'workspace-tool-setup' };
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
  toolkit.configs.connection = { status: 'configured', transport: 'streamable_http', url: 'https://tools.corp.test/wiki/mcp', authentication: { method: 'oauth' } };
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

function legacySourcesState() {
  const entities = buildEntities().map(row => {
    const mapping = sourceMigration.entities.find(m => m.resource_id === row.resource_id);
    if (!mapping) return row;
    const legacy = { ...row, __entity_type__: mapping.from_entity_type, __entity_id__: mapping.from_entity_id, source_kind: mapping.from_source_kind };
    for (const name of Object.keys(legacy).filter(k => k.startsWith('access_'))) delete legacy[name];
    return legacy;
  });
  const relations = buildRelations().map(row => {
    for (const end of ['src', 'dest']) {
      const mapping = sourceMigration.entities.find(m => nativeID(find(m.resource_id)) === row[`__${end}_entity_id__`]);
      if (mapping) Object.assign(row, { [`__${end}_entity_id__`]: mapping.from_entity_id, [`__${end}_entity_type__`]: mapping.from_entity_type });
    }
    return row;
  });
  const models = [...clone(previous.elements.filter(m => !['runbook_set', 'runbook_link'].includes(m.kind) && m.name !== '知识库')), clone(buildModels().elements.find(m => m.name === '知识库')), clone(catalog.runbook), clone(catalog.runbook_link)];
  const published = { workspace: catalog.workspace.id, managed_by: catalog.workspace.labels.catalog_id, models: clone(models), resources: clone(entities) };
  return { state: { models, entities, relations }, published };
}

test('sources share one type and retain logical identities and provenance/storage roles', () => {
  const models = buildModels().elements;
  assert.deepEqual(models.filter(m => m.kind === 'entity_set').map(m => m.name).sort(), ['知识主题', '知识库', '知识来源'].sort());
  assert.equal(models.length, 9);
  const sources = catalog.nodes.filter(n => n.node_type === 'knowledge_source');
  assert.deepEqual(sources.map(n => [n.resource_id, n.source_kind]), [['system:bpcs', '业务系统'], ['source:testcase-repository', '代码仓']]);
  assert.equal(sources[0].access_mode, 'mcp');
  assert.equal(sources[0].access_bindings[0].operation, '问题单查询');
  assert.equal(sources[0].access_bindings[0].binding_status, 'placeholder');
  assert.equal(sources[1].access_bindings.length, 0);
  assert.equal(catalog.relations.filter(r => r.type === '来源于').length, 2);
  assert.equal(catalog.relations.filter(r => r.type === '存放于').length, 1);
});

test('source bindings require the source RunbookLink and actual entity context', () => {
  const { resource: manual, models } = configuredManual();
  const source = { ...find('system:bpcs'), __domain__: catalog.domain, __entity_type__: '知识来源', access_mode: 'skill', access_bindings: clone(manual.access_bindings) };
  assert.equal(resolveAccess(source, models, '检索')[0].status, 'ready');
  assert.equal(resolveAccess(source, models.filter(m => m.name !== '知识来源挂接知识访问指引'), '检索')[0].status, 'blocked');
  assert.equal(resolveAccess({ ...source, access_bindings: [] }, models, '检索')[0].status, 'blocked');
});

test('source retyping preserves extension fields, first-seen time, and relation annotations', () => {
  const { state, published } = legacySourcesState();
  state.entities[0].user_note = 'preserve source annotation';
  state.entities[0].__first_observed_time__ = 12345;
  state.relations[0].user_note = 'preserve edge annotation';
  state.relations[0].__first_observed_time__ = 12345;
  state.relations[0].src = 'computed old source';
  state.relations[0].dest = 'computed old destination';
  state.relations[0].relation = state.relations[0].__relation_type__;
  preflight(state, buildModels(), published);
  const migration = planSourceMigration(state);
  assert.equal(migration.entities.length, 2);
  assert.equal(migration.relations.length, 3);
  const moved = buildEntities(state.entities).find(e => e.resource_id === 'system:bpcs');
  assert.equal(moved.__entity_type__, '知识来源');
  assert.equal(moved.user_note, state.entities[0].user_note);
  assert.equal(moved.__first_observed_time__, 12345);
  const movedEdge = buildRelations(state.relations)[0];
  assert.equal(movedEdge.user_note, state.relations[0].user_note);
  assert.equal(movedEdge.__first_observed_time__, 12345);
  for (const name of ['src', 'dest', 'relation']) assert(!(name in movedEdge), 'Do not write computed topology aliases');
});

test('source migration refuses unregistered entities, foreign ownership, and extra edges', () => {
  const { state } = legacySourcesState();
  const unknown = clone(state);
  unknown.entities.push({ ...unknown.entities[0], __entity_type__: '数据接口', __entity_id__: 'unregistered-api', resource_id: 'api:custom' });
  assert.throws(() => planSourceMigration(unknown), /Unmapped entity/);
  const foreign = clone(state);
  foreign.entities[0].managed_by = 'someone-else';
  assert.throws(() => planSourceMigration(foreign), /another owner/);
  const extra = clone(state);
  extra.relations.push({ ...extra.relations[0], __relation_type__: '另有关系' });
  assert.throws(() => planSourceMigration(extra), /unreviewed relation/);
});

test('source migration protects changed live URLs and external model references', () => {
  const { state, published } = legacySourcesState();
  const modified = clone(state);
  modified.entities.find(e => e.resource_id === 'source:testcase-repository').repository_url = 'https://git.corp.test/do-not-overwrite.git';
  assert.throws(() => preflight(modified, buildModels(), published), /Resource drift/);
  const referenced = clone(state);
  referenced.models.push({ kind: 'entity_set_link', domain: catalog.domain, name: '用户自定义关系', spec: { src: { domain: catalog.domain, kind: 'entity_set', name: '业务系统' }, dest: { domain: catalog.domain, kind: 'entity_set', name: '知识库' } } });
  assert.throws(() => preflight(referenced, buildModels(), published), /still references a retiring/);
});

test('source migration supports reviewed partial state and becomes a no-op after retirement', () => {
  const { state, published } = legacySourcesState();
  const target = buildModels();
  const partial = clone(state);
  partial.entities.push(...buildEntities(state.entities).filter(e => e.__entity_type__ === '知识来源'));
  partial.models.push(...target.elements.filter(m => !partial.models.some(p => p.kind === m.kind && p.name === m.name)));
  preflight(partial, target, published);
  assert.equal(planSourceMigration(partial).entities.length, 2);
  const completed = { models: target.elements, entities: buildEntities(state.entities), relations: buildRelations(state.relations) };
  preflight(completed, target);
  assert.deepEqual(planSourceMigration(completed), { entities: [], relations: [] });
});

function remoteToolkit() {
  return { configs: { connection: { status: 'configured', transport: 'streamable_http', url: 'https://tools.corp.test/mcp', authentication: { method: 'oauth' } } } };
}

test('MCP connection requires portable endpoint metadata even for a known host alias', () => {
  assert.equal(resolveMcpConnection({ properties: { host_binding_ref: 'installed-alias' } }).status, 'blocked');
  const toolkit = remoteToolkit();
  assert.equal(resolveMcpConnection(toolkit).status, 'ready');
  toolkit.configs.connection.transport = 'sse';
  assert.equal(resolveMcpConnection(toolkit).status, 'ready');
  toolkit.configs.connection.transport = 'guess';
  assert.equal(resolveMcpConnection(toolkit).status, 'blocked');
});

test('MCP rejects placeholder, relative, unsafe, and credential-bearing endpoint URLs', () => {
  for (const url of ['https://example.invalid/mcp', '/mcp', 'tools.corp.test/mcp', 'file:///mcp', 'https://user:secret@tools.corp.test/mcp', 'https://tools.corp.test/mcp?token=secret', 'https://tools.corp.test/mcp#secret']) {
    const toolkit = remoteToolkit();
    toolkit.configs.connection.url = url;
    const result = resolveMcpConnection(toolkit);
    assert.equal(result.status, 'blocked', url);
    assert.equal(result.url, undefined, 'Do not repeat unsafe URLs in resolver output');
  }
});

test('MCP credentials resolve by host reference and inline values are never returned', () => {
  const toolkit = remoteToolkit();
  toolkit.configs.connection.authentication = { method: 'host_managed', credential_ref: 'vault:case-wiki' };
  assert.equal(resolveMcpConnection(toolkit).status, 'ready');
  toolkit.configs.connection.authentication.token = 'private-secret';
  toolkit.configs.connection.headers = { Authorization: 'private-secret' };
  const result = resolveMcpConnection(toolkit);
  assert.equal(result.status, 'blocked');
  assert(!JSON.stringify(result).includes('private-secret'));
  toolkit.configs.connection.authentication = { method: 'host_managed', credential_ref: 'example-token' };
  delete toolkit.configs.connection.headers;
  assert.equal(resolveMcpConnection(toolkit).status, 'blocked');
});

test('stdio declares a fixed package version and launch contract without pretending it is installed', () => {
  const toolkit = { configs: { connection: { status: 'configured', transport: 'stdio', command: 'node', args: ['server.js'], env_refs: { BPCS_TOKEN: 'HOST_BPCS_TOKEN' }, authentication: { method: 'none' } }, installation: { status: 'configured', mode: 'install_package', package_url: 'https://tools.corp.test/bpcs-server.zip', version: '1.2.3', instructions: 'Install the verified archive and launch the declared command.' } } };
  const result = resolveMcpConnection(toolkit);
  assert.equal(result.status, 'ready');
  assert.equal(result.url, undefined);
  assert.equal(result.host_installed, undefined);
  assert.equal(resolveInstallation(toolkit, 'mcp', result).status, 'ready');
  toolkit.configs.installation.version = 'latest';
  assert.equal(resolveInstallation(toolkit, 'mcp', result).status, 'blocked');
  assert.equal(resolveMcpConnection(toolkit).status, 'ready', 'Incomplete install metadata does not disable an existing configured host capability');
  toolkit.configs.installation.version = '1.2.3';
  toolkit.configs.connection.url = 'https://tools.corp.test/mcp';
  assert.equal(resolveMcpConnection(toolkit).status, 'blocked');
});

test('setup guide bootstraps from inline text without needing platform or Skill installation', () => {
  const result = resolveSetupGuide(catalog.runbook, 'workspace-tool-setup');
  assert.equal(result.status, 'ready');
  assert.equal(result.host_installation_required, false);
  assert(result.instructions.includes('不需要先安装本指引'));
  assert.equal(result.platform_status, 'blocked');
  assert.equal(result.platform_url, undefined);
  const { resource, models } = configuredManual();
  const [access] = resolveAccess(resource, models);
  assert.equal(access.status, 'ready', 'Placeholder platform does not disable an already-installed configured capability');
  assert.equal(access.setup_guide.platform_status, 'blocked');
});

test('platform needs both a real URL and a non-placeholder installation prompt', () => {
  const set = clone(catalog.runbook);
  const guide = set.spec.skills.find(s => s.name === 'workspace-tool-setup');
  Object.assign(guide.metadata, { platform_status: 'configured', platform_name: '企业工具中心', platform_url: 'https://tools.corp.test/catalog' });
  assert.equal(resolveSetupGuide(set, guide.name).platform_status, 'blocked');
  guide.metadata.installation_prompt = '按 {tool_name} 和 {tool_kind} 查找受信任版本，并核对 {host_name} 的安装步骤。';
  assert.equal(resolveSetupGuide(set, guide.name).platform_status, 'ready');
  guide.files = [];
  assert.equal(resolveSetupGuide(set, guide.name).status, 'blocked');
});

test('setup instructions cannot be selected as a knowledge retrieval Skill', () => {
  const { resource, models } = configuredManual();
  resource.access_bindings[0].entry_ref.name = 'workspace-tool-setup';
  const guide = models.find(m => m.kind === 'runbook_set').spec.skills.find(s => s.name === 'workspace-tool-setup');
  Object.assign(guide.metadata, { binding_status: 'configured', executable: 'true' });
  const result = resolveAccess(resource, models)[0];
  assert.equal(result.status, 'blocked');
  assert(result.reasons.some(s => s.includes('Tool setup guide cannot')));
});

test('BPCS original-ticket access remains distinct from case Wiki access', () => {
  const models = buildModels().elements;
  const bpcs = { ...find('system:bpcs'), __domain__: catalog.domain, __entity_type__: '知识来源' };
  const [ticket] = resolveAccess(bpcs, models, '问题单查询');
  const [wiki] = resolveAccess(find('kb:non-problem-cases'), models, '检索');
  assert.notEqual(ticket.mcp_server_ref, wiki.mcp_server_ref);
  assert.notEqual(ticket.mcp_tool_name, wiki.mcp_tool_name);
  assert.equal(ticket.setup_guide.skill_id, wiki.setup_guide.skill_id);
  assert.equal(ticket.status, 'blocked');
  assert.equal(ticket.connection.status, 'blocked');
  assert(!ticket.reasons.includes('No verified applicable RunbookLink'));
});

test('complete tool-specific remote setup can proceed without a configured platform', () => {
  const toolkit = remoteToolkit();
  toolkit.configs.installation = { status: 'configured', mode: 'register_remote', instructions: 'Register the declared endpoint using the host configuration, then rediscover tools.' };
  assert.equal(resolveInstallation(toolkit, 'mcp', resolveMcpConnection(toolkit)).status, 'ready');
  assert.equal(resolveSetupGuide(catalog.runbook, 'workspace-tool-setup').platform_status, 'blocked');
  toolkit.configs.installation.mode = 'install_package';
  assert.equal(resolveInstallation(toolkit, 'mcp', resolveMcpConnection(toolkit)).status, 'blocked');
});

test('Skill installation instructions resolve separately from resource configuration', () => {
  const { resource, models } = configuredManual();
  const skill = models.find(m => m.kind === 'runbook_set').spec.skills[0];
  assert.equal(resolveAccess(resource, models)[0].installation.status, 'blocked');
  skill.skill_url = 'https://tools.corp.test/skills/manual-search-2.1.0.zip';
  Object.assign(skill.metadata, { installation_status: 'configured', installation_mode: 'install_skill', installation_version: '2.1.0', installation_instructions: 'Install the complete package into the host Skill directory and rediscover it.' });
  const result = resolveAccess(resource, models)[0];
  assert.equal(result.status, 'ready');
  assert.equal(result.installation.status, 'ready');
  assert.equal(result.setup_guide.platform_status, 'blocked');
  assert.equal(result.host_verification_required, true);
  skill.skill_url = 'https://example.invalid/skill.zip';
  assert.equal(resolveAccess(resource, models)[0].installation.status, 'blocked');
});
