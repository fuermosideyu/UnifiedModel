#!/usr/bin/env node
// Explicit, resumable v5 -> v6 migration using public APIs only. Default is dry-run.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const root=path.dirname(fileURLToPath(import.meta.url));
export const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
export const stable=x=>JSON.stringify(canonical(x));
const eq=(a,b)=>stable(a)===stable(b);
export const clean=e=>Object.fromEntries(Object.entries(e).filter(([k,v])=>v!==null&&!['__deleted__','id','src','dest','relation'].includes(k)));
export const modelKey=e=>[e.domain,e.name,e.kind].join('/');
export const entityKey=e=>[e.__domain__,e.__entity_type__,e.__entity_id__].join('/');
export const relationKey=e=>[e.__src_domain__,e.__src_entity_type__,e.__src_entity_id__,e.__relation_type__,e.__dest_domain__,e.__dest_entity_type__,e.__dest_entity_id__].join('/');
// Three-way merge protects edits made after the recorded baseline and preserves unknown additions.
export function mergeOwned(base,desired,current,where='model') {
  if(eq(current,desired))return current;
  if(eq(current,base))return desired;
  if(eq(base,desired))return current;
  const named=x=>Array.isArray(x)&&x.every(e=>e&&typeof e==='object'&&typeof e.name==='string');
  if(named(current)&&(desired===undefined||named(desired))&&(base===undefined||named(base))){
    const b=new Map((base||[]).map(e=>[e.name,e])),d=new Map((desired||[]).map(e=>[e.name,e])),c=new Map(current.map(e=>[e.name,e]));
    for(const name of new Set([...b.keys(),...d.keys()])){const v=mergeOwned(b.get(name),d.get(name),c.get(name),where+'.'+name);if(v===undefined)c.delete(name);else c.set(name,v);}
    return c.size?[...c.values()]:desired;
  }
  const obj=x=>x&&typeof x==='object'&&!Array.isArray(x);
  if(obj(current)&&obj(desired)&&(base===undefined||obj(base))){
    const out={...current};for(const k of new Set([...Object.keys(base||{}),...Object.keys(desired)])){
      const v=mergeOwned(base?.[k],desired[k],current[k],where+'.'+k);if(v===undefined)delete out[k];else out[k]=v;
    }return out;
  }
  throw new Error('Concurrent or unrelated value conflict: '+where);
}
const retiredTypes=new Set(['issue','case','root_cause','problem','analysis','attribution','evidence','problem_type','fault_category','phenomenon'].map(n=>'non_problem.'+n));
export function planMigration(base,desired,current,fixtures,retiredLogIds=[]) {
  const wanted=new Map(desired.map(e=>[modelKey(e),e])),old=new Map(base.model.map(e=>[modelKey(e),e]));
  const retired=new Set([...old.keys()].filter(k=>!wanted.has(k)));
  const removedModels=[],changedModels=[],resultingModels=[];
  for(const e of current.model){const k=modelKey(e);if(retired.has(k)){assert(eq(e,old.get(k)),'Refusing to delete modified model '+k);removedModels.push(e);}else if(wanted.has(k)){
    const next=mergeOwned(old.get(k),wanted.get(k),e,k);if(!eq(next,e))changedModels.push(next);resultingModels.push(next);wanted.delete(k);
  }else resultingModels.push(e);}
  for(const e of wanted.values()){changedModels.push(e);resultingModels.push(e);}
  for(const e of resultingModels)assert(!retiredTypes.has(e.name)&&!retiredTypes.has(e.spec?.src?.name)&&!retiredTypes.has(e.spec?.dest?.name),'Unexpected retired type dependency '+e.name);
  const removedEntities=[],removedRelations=[];
  const logIds=new Set(retiredLogIds);
  const retireEntity=e=>retiredTypes.has(e.__entity_type__) || (e.__entity_type__==='non_problem.log_source'&&logIds.has(e.__entity_id__));
  const retireEndpoint=(e,side)=>retiredTypes.has(e['__'+side+'_entity_type__']) || (e['__'+side+'_entity_type__']==='non_problem.log_source'&&logIds.has(e['__'+side+'_entity_id__']));
  for(const [kind,key,removed]of [['entities',entityKey,removedEntities],['relations',relationKey,removedRelations]]){
    const oldRecords=new Map(base[kind].map(e=>[key(e),e]));
    for(const e of current[kind]){
      const shouldRemove=kind==='entities'&&retireEntity(e);
      const dependent=kind==='relations'&&(retireEndpoint(e,'src')||retireEndpoint(e,'dest'));
      if(shouldRemove||dependent){assert.equal(e.data_origin,'synthetic','Refusing to retire non-synthetic record');const original=oldRecords.get(key(e));
        assert(original&&eq(clean(e),clean(original)),'Refusing to retire unknown/modified record '+key(e));removed.push(e);}
    }
  }
  const added={};
  for(const [kind,key]of [['entities',entityKey],['relations',relationKey]]){
    const existing=new Map(current[kind].map(e=>[key(e),e]));added[kind]=[];
    for(const e of fixtures[kind]){const found=existing.get(key(e));if(found){assert.equal(found.data_origin,'synthetic','Fixture collision');for(const [f,v]of Object.entries(e))assert(eq(found[f],v),'Fixture collision at '+key(e)+':'+f);}else added[kind].push(e);}
  }
  return{removedModels,changedModels,resultingModels,removedEntities,removedRelations,added};
}
export async function main(args=process.argv.slice(2)) {
  const option=(name,fallback)=>{const i=args.indexOf(name);if(i<0)return fallback;assert(args[i+1]&&!args[i+1].startsWith('--'),'Missing '+name);return args[i+1];};
  const address=option('--url','http://localhost:8080').replace(/\/$/,''),workspace='non-problem-analysis',apply=args.includes('--apply');
  const read=n=>JSON.parse(fs.readFileSync(path.join(root,n),'utf8'));
  const manifest=read('sample-data/manifest.json');
  assert.equal(manifest.fixture_id,'non-problem-analysis-v6','Explicit v6 manifest required');
  assert.equal(manifest.migration_baseline,'validation/resources-v5-before.json','Unexpected baseline');
  const base=read(manifest.migration_baseline),desired=read('model.json').elements,fixtures={entities:read('sample-data/entities.json'),relations:read('sample-data/relations.json')};
  const report={generated_at:new Date().toISOString(),workspace,address,apply,writes:[],real_sources_connected:false};
  async function api(route,body,method=body===undefined?'GET':'POST'){
    const res=await fetch(address+route,{method,headers:{'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
    const text=await res.text();let data;try{data=JSON.parse(text);}catch{throw Error(route+': '+text);}assert(res.ok&&data.success!==false,route+' '+res.status+' '+text);return data;
  }
  async function query(q){const p=await api('/api/v1/query/'+workspace+'/execute',{query:q}),t=p.data?.header?p.data:p;assert(Array.isArray(t.header)&&Array.isArray(t.data));assert(t.data.length<1000,'Incomplete snapshot');return t.data.map(r=>Object.fromEntries(t.header.map((k,i)=>[k,r[i]])));}
  async function snapshot(){return{workspace:await api('/api/v1/workspaces/'+workspace),model:await query('.umodel | limit 1000'),entities:await query('.entity | limit 1000'),relations:await query('.topo | limit 1000')};}
  const digest=v=>createHash('sha256').update(stable(v)).digest('hex');
  async function writeRecords(kind,records,method){if(!records.length)return;const payload=records.map(e=>({...clean(e),__method__:method}));const result=await api('/api/v1/entitystore/'+workspace+'/'+kind+':write',{[kind]:payload,partial_success:false,idempotency_key:'npa-v6:'+method+':'+kind+':'+digest(payload)});report.writes.push({kind,method,count:records.length,result});assert.equal(result.failed,0,JSON.stringify(result));assert.equal(result.accepted,records.length,JSON.stringify(result));}
  let before;
  try{
    before=await snapshot();const plan=planMigration(base,desired,before,fixtures,manifest.retired_log_source_ids);
    const validation=await api('/api/v1/umodel/'+workspace+'/validate',{elements:plan.resultingModels});assert.equal(validation.valid,true,JSON.stringify(validation));
    report.plan={retire_models:plan.removedModels.length,update_models:plan.changedModels.length,retire_entities:plan.removedEntities.length,retire_relations:plan.removedRelations.length,add_entities:plan.added.entities.length,add_relations:plan.added.relations.length};
    report.validation=validation;
    if(apply){
      const filename='resource-migration-'+new Date().toISOString().replace(/[:.]/g,'-')+'-before.json';fs.writeFileSync(path.join(root,'validation',filename),JSON.stringify(before,null,2)+'\n',{flag:'wx'});report.snapshot=filename;
      // Re-read immediately before first mutation; fail if another writer changed the workspace.
      assert(eq(before,await snapshot()),'Workspace changed during preflight; no writes performed');
      await writeRecords('relations',plan.removedRelations,'Delete');await writeRecords('entities',plan.removedEntities,'Delete');
      if(plan.removedModels.length){const result=await api('/api/v1/umodel/'+workspace+'/elements',{ids:plan.removedModels.map(modelKey)},'DELETE');report.writes.push({kind:'model_delete',result});assert.equal(result.failed,0,JSON.stringify(result));}
      if(plan.changedModels.length){const result=await api('/api/v1/umodel/'+workspace+'/elements',{elements:plan.changedModels});report.writes.push({kind:'model_upsert',result});assert.equal(result.failed,0,JSON.stringify(result));assert.equal(result.accepted,plan.changedModels.length);}
      await writeRecords('entities',plan.added.entities,'Update');await writeRecords('relations',plan.added.relations,'Update');
      const description=manifest.workspace_description;
      if(before.workspace.description!==description||before.workspace.labels?.sample_fixture!=='non-problem-analysis-v6'){
        const current=await api('/api/v1/workspaces/'+workspace);assert.equal(current.resource_version,before.workspace.resource_version,'Workspace metadata changed');
        await api('/api/v1/workspaces/'+workspace,{description,labels:{sample_fixture:'non-problem-analysis-v6'},replace_labels:false,replace_config:false,if_match_version:current.resource_version},'PUT');report.writes.push({kind:'workspace_metadata'});
      }
      const after=await snapshot();report.after_counts={model:after.model.length,entities:after.entities.length,relations:after.relations.length};
      const replay=planMigration(base,desired,after,fixtures,manifest.retired_log_source_ids);assert.equal(replay.removedModels.length+replay.changedModels.length+replay.removedEntities.length+replay.removedRelations.length+replay.added.entities.length+replay.added.relations.length,0,'Migration did not converge');
      assert(eq(after.workspace.config,before.workspace.config)&&after.workspace.name===before.workspace.name,'Workspace name/config changed');
      for(const[k,v]of Object.entries(before.workspace.labels||{}))if(k!=='sample_fixture')assert(eq(after.workspace.labels[k],v),'Unrelated label changed');
      for(const[kind,key,removed]of [['entities',entityKey,plan.removedEntities],['relations',relationKey,plan.removedRelations]]){
        const retired=new Set(removed.map(key)),lookup=new Map(after[kind].map(e=>[key(e),e]));
        for(const old of before[kind])if(!retired.has(key(old)))assert(eq(clean(lookup.get(key(old))||{}),clean(old)),'Unrelated record changed '+key(old));
      }
      assert(eq([...after.model].sort((a,b)=>modelKey(a).localeCompare(modelKey(b))),[...plan.resultingModels].sort((a,b)=>modelKey(a).localeCompare(modelKey(b)))),'Model read-back mismatch');
      report.preservation_verified=true;report.replay_has_no_pending_changes=true;
    }
    report.passed=true;
  }catch(error){report.passed=false;report.error=String(error);if(apply&&before){try{report.observed_after_error=await snapshot();}catch(readError){report.readback_error=String(readError);}}process.exitCode=1;}
  const out=path.resolve(option('--report',path.join(root,'validation',apply?'resource-migration.json':'resource-migration-plan.json')));fs.writeFileSync(out,JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify({passed:report.passed,apply,plan:report.plan,writes:report.writes.length,report:out,error:report.error},null,2));return report;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)await main();
