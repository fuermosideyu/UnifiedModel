import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mergeOwned,planMigration} from './migrate.mjs';
test('three-way merge preserves unrelated fields and extra named items',()=>{
  const base={name:'a',spec:{skills:[{name:'main',metadata:{status:'planned'}}]}},desired={name:'a',spec:{skills:[{name:'main',metadata:{status:'implemented'}}]}};
  const live=structuredClone(base);live.spec.extra='keep';live.spec.skills.push({name:'user'});live.spec.skills[0].metadata.custom='keep';
  assert.deepEqual(mergeOwned(base,desired,live),{name:'a',spec:{extra:'keep',skills:[{name:'main',metadata:{status:'implemented',custom:'keep'}},{name:'user'}]}});
});
test('concurrent changes fail before mutation',()=>assert.throws(()=>mergeOwned({value:'old'},{value:'new'},{value:'user'}),/conflict/));
test('replay accepts the desired state',()=>assert.deepEqual(mergeOwned({value:1},{value:2},{value:2}),{value:2}));
test('removing an owned named item preserves custom additions',()=>assert.deepEqual(mergeOwned([{name:'old'}],undefined,[{name:'old'},{name:'custom'}]),[{name:'custom'}]));
test('retirement rejects a non-synthetic runtime entity',()=>{
  const e={__domain__:'non_problem',__entity_type__:'non_problem.issue',__entity_id__:'id',data_origin:'real'};
  const state={model:[],entities:[e],relations:[]};assert.throws(()=>planMigration(state,[],state,{entities:[],relations:[]}),/non-synthetic/);
});
test('retirement rejects a synthetic record modified since the baseline',()=>{
  const e={__domain__:'non_problem',__entity_type__:'non_problem.issue',__entity_id__:'id',data_origin:'synthetic'};
  const base={model:[],entities:[e],relations:[]},live={...base,entities:[{...e,user_note:'keep'}]};
  assert.throws(()=>planMigration(base,[],live,{entities:[],relations:[]}),/modified record/);
});
test('resource relationships are preserved when their endpoints remain',()=>{
  const r={__src_domain__:'non_problem',__src_entity_type__:'non_problem.diagnostic_script',__src_entity_id__:'s',__relation_type__:'参考知识',__dest_domain__:'non_problem',__dest_entity_type__:'non_problem.knowledge_base',__dest_entity_id__:'k',data_origin:'synthetic'};
  const state={model:[],entities:[],relations:[r]};
  const p=planMigration(state,[],state,{entities:[],relations:[r]});
  assert.equal(p.removedRelations.length,0);assert.equal(p.added.relations.length,0);
});
test('only explicitly listed synthetic log records are retired',()=>{
  const known={__domain__:'non_problem',__entity_type__:'non_problem.log_source',__entity_id__:'sample',data_origin:'synthetic'};
  const other={...known,__entity_id__:'real',data_origin:'real'};
  const state={model:[],entities:[known,other],relations:[]};
  assert.equal(planMigration(state,[],state,{entities:[],relations:[]}).removedEntities.length,0);
  const p=planMigration(state,[],state,{entities:[],relations:[]},['sample']);
  assert.deepEqual(p.removedEntities,[known]);
});
test('log allowlist does not authorize retirement of real data',()=>{
  const e={__domain__:'non_problem',__entity_type__:'non_problem.log_source',__entity_id__:'sample',data_origin:'real'};
  const state={model:[],entities:[e],relations:[]};
  assert.throws(()=>planMigration(state,[],state,{entities:[],relations:[]},['sample']),/non-synthetic/);
});
test('new relationships to a retiring log stop the migration',()=>{
  const e={__domain__:'non_problem',__entity_type__:'non_problem.log_source',__entity_id__:'sample',data_origin:'synthetic'};
  const base={model:[],entities:[e],relations:[]};
  const live={...base,relations:[{__src_entity_type__:'non_problem.log_source',__src_entity_id__:'sample',__dest_entity_type__:'custom',__dest_entity_id__:'x',data_origin:'synthetic'}]};
  assert.throws(()=>planMigration(base,[],live,{entities:[],relations:[]},['sample']),/unknown\/modified/);
});
test('Wiki-owned vocabulary retirement rejects real records',()=>{
  for(const type of ['problem_type','fault_category','phenomenon']){
    const state={model:[],entities:[{__domain__:'non_problem',__entity_type__:'non_problem.'+type,__entity_id__:'x',data_origin:'real'}],relations:[]};
    assert.throws(()=>planMigration(state,[],state,{entities:[],relations:[]}),/non-synthetic/);
  }
});
