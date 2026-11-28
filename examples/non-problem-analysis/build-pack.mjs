#!/usr/bin/env node
// Generate the v6 resource/capability package; never writes to a running service.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const root=path.dirname(fileURLToPath(import.meta.url));
const skillRoot=path.resolve(root,'../../skills/non-problem-analysis');
const baselineFile='validation/resources-v5-before.json';
const baseline=JSON.parse(fs.readFileSync(path.join(root,baselineFile),'utf8'));
const retiredTypes=['problem_type','fault_category','phenomenon'].map(n=>'non_problem.'+n);
const retiredSet=new Set(retiredTypes);
const elements=structuredClone(baseline.model.filter(e=>!retiredSet.has(e.name)&&!retiredSet.has(e.spec?.src?.name)&&!retiredSet.has(e.spec?.dest?.name)));
assert.equal(elements.length,13,'Unexpected baseline; review the owned migration scope');
const byName=n=>elements.find(e=>e.name==='non_problem.'+n);
byName('log_source').spec.display_name={zh_cn:'日志资源类型',en_us:'Log resource type'};
byName('log_source').spec.description={
  zh_cn:'UE／基站日志的资源类型与查询能力挂接；日志位置在分析时传入，默认不登记实际日志实例。',
  en_us:'Resource type and query bindings for UE/base-station logs; supply locations at analysis time without registering log instances.'};
byName('knowledge_base').spec.description={
  zh_cn:'统一 LLM Wiki 入口；问题类型、故障分类、标准化现象、历史案例与原因机制均由知识库维护，不在 UModel 复制词条。',
  en_us:'Unified LLM Wiki entry; problem types, fault categories, standardized phenomena, cases and mechanisms stay in the Wiki without duplicate UModel terms.'};
byName('diagnostic_script').spec.description={
  zh_cn:'可选择的诊断脚本索引；适用分类与现象按 Wiki 和仓库契约核验，不依赖 UModel 分类节点。',
  en_us:'Selectable diagnostic script index; verify applicability against Wiki and repository contracts without UModel classification nodes.'};
const files=['SKILL.md','references/access.md','references/log-correlation.md','references/analysis-contract.md','scripts/resolve-bindings.cjs','scripts/correlate-logs.cjs']
  .map(name=>({name,content:fs.readFileSync(path.join(skillRoot,name),'utf8')}));
const main=byName('analysis.methods').spec.skills.find(s=>s.name==='non-problem-analysis');
main.files=files;main.metadata.package_version='1.1.0';
const clean=e=>Object.fromEntries(Object.entries(e).filter(([k,v])=>v!==null&&!['__deleted__','id','src','dest','relation'].includes(k)));
const retiredLogIds=['0009','000a','000b','000c','000d','000e','000f'].map(s=>'ffffffffffffffffffffffffffff'+s);
const retainedTypes=new Set(['non_problem.knowledge_base','non_problem.code_repository','non_problem.diagnostic_script']);
const entities=baseline.entities.filter(e=>retainedTypes.has(e.__entity_type__)).map(clean);
assert.equal(entities.length,3,'Unexpected resource fixture count');
const relations=baseline.relations.filter(r=>retainedTypes.has(r.__src_entity_type__)&&retainedTypes.has(r.__dest_entity_type__)).map(clean);
assert.equal(relations.length,2,'Unexpected resource relation count');
const queries=[];
function q(id,title,query,expected,entity_data){queries.push({id,title,request:{query,...(entity_data?{entity_data}:{})},expected});}
q('Q01','四类资源，无重复知识词条',".umodel with(domain='non_problem', kind='entity_set') | project name | sort name | limit 100",{min_count:4,contains:elements.filter(e=>e.kind==='entity_set').map(e=>({name:e.name}))});
for(const[i,type]of ['issue','case','root_cause','problem','analysis','attribution','evidence','problem_type','fault_category','phenomenon'].entries())
  q('Q'+String(i+2).padStart(2,'0'),'不存在 '+type,".umodel | where name = 'non_problem."+type+"'",{rows:[]});
q('Q12','旧模拟日志实例已清理',".entity with(domain='non_problem', name='non_problem.log_source') | where "+retiredLogIds.map(id=>"__entity_id__ = '"+id+"'").join(' or ')+" | project source_id",{rows:[]});
const transientQuery=".entity with(domain='non_problem', name='non_problem.log_source') | where source_id = 'SYN-TRANSIENT-NOT-STORED'";
q('Q13','未登记日志也能开始方法发现',transientQuery,{rows:[]});
for(const[i,kind,key,excluded]of [[14,'ue','query-ue-logs','query-base-station-logs'],[15,'base_station','query-base-station-logs','query-ue-logs'],[16,'base_station_excel','query-base-station-logs','query-ue-logs']])
  q('Q'+i,kind+' 从临时输入发现查询能力',".entity_set with(domain='non_problem', name='non_problem.log_source') | entity-call list_skills()",
    {contains:[{skill_name:'non-problem-analysis','metadata.implementation_status':'implemented'},{skill_name:key,'metadata.host_resolution_required':'true'}],absent:[{skill_name:excluded}]},
    {header:['source_id','source_kind','raw_path'],data:[['SYN-TRANSIENT-NOT-STORED',kind,'runtime-input://unregistered/'+kind]]});
q('Q17','未知日志侧仅发现主 Skill',".entity_set with(domain='non_problem', name='non_problem.log_source') | entity-call list_skills()",
  {contains:[{skill_name:'non-problem-analysis'}],absent:[{skill_name:'query-ue-logs'},{skill_name:'query-base-station-logs'}]},
  {header:['source_kind'],data:[['unknown']]});
q('Q18','脚本实现仓库',".topo | graph-call cypher(`MATCH (s {script_id: 'SYN-SCRIPT-001'})-[:``实现于``]->(r) RETURN r.repository_id AS repository_id`)",{rows:[{repository_id:'SYN-REPO-001'}]});
q('Q19','同一知识入口',".topo | graph-call cypher(`MATCH (s {script_id: 'SYN-SCRIPT-001'})-[:``参考知识``]->(k) RETURN k.knowledge_base_id AS knowledge_base_id, k.binding_roles AS binding_roles`)",{rows:[{knowledge_base_id:'SYN-KB-001',binding_roles:'wiki_search,wiki_read'}]});
q('Q20','主 Skill 已同步到新版',".entity_set with(domain='non_problem', name='non_problem.diagnostic_script') | entity-call list_skills()",{contains:[{skill_name:'non-problem-analysis','metadata.package_version':'1.1.0'}]});
q('Q21','脚本占位不执行',".entity with(domain='non_problem', name='non_problem.diagnostic_script') | where script_id = 'SYN-SCRIPT-001' | project implementation_status,entry_point",{rows:[{implementation_status:'placeholder',entry_point:''}]});
q('Q22','临时日志路径没有自动入库',transientQuery,{rows:[]});
q('Q23','日志节点明确为资源类型',".umodel | where name = 'non_problem.log_source'",{count:1,contains:[{'spec.display_name.zh_cn':'日志资源类型'}]});
q('Q24','知识内容归 Wiki 维护',".umodel | where name = 'non_problem.knowledge_base'",{count:1,contains:[{'spec.description.zh_cn':byName('knowledge_base').spec.description.zh_cn}]});
const manifest={
  fixture_id:'non-problem-analysis-v6',data_origin:'synthetic',source_model_workspace:'non-problem-analysis',source_model_inspected_on:'2026-11-27',target_workspace:'non-problem-analysis',
  migration_baseline:baselineFile,retired_log_source_ids:retiredLogIds,
  workspace_description:'非问题分析资源与能力模型；分类、现象、案例和原因知识统一由 LLM Wiki 维护。保留知识库、分析代码仓、诊断脚本和日志资源类型；日志路径在分析时传入，无需预先入库。主 Skill 在宿主组织两侧日志关联与候选检验；外部入口待绑定。',
  entity_count:entities.length,relation_count:relations.length,model_element_count:elements.length,
  skill_status:'implemented_external_bindings_pending',real_sources_connected:false,
  workspace_config:{domain_display_names:{non_problem:'非问题分析'}}
};
for(const[file,data]of [['model.json',{elements}],['sample-data/entities.json',entities],['sample-data/relations.json',relations],['sample-data/manifest.json',manifest],['queries.json',queries]])
  fs.writeFileSync(path.join(root,file),JSON.stringify(data,null,2)+'\n');
console.log(JSON.stringify({model_elements:elements.length,entities:entities.length,relations:relations.length,queries:queries.length,log_instances_seeded:0,embedded_files:files.length}));
