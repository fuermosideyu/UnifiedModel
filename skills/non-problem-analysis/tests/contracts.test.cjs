'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {correlateLogs} = require('../scripts/correlate-logs.cjs');
const {resolveBindings} = require('../scripts/resolve-bindings.cjs');
const identity = value => ({namespace: 'synthetic-capture', value, evidence_refs: ['fixture://metadata']});
const event = (id, time = 1000) => ({event_id: id, locator: 'fixture://frame/' + id, timestamp_ms: time,
  match_key: {namespace: 'synthetic-protocol', scope: 'execution-1/ue-1/connection-1', value: 'message-1'}, key_evidence_refs: ['fixture://key/' + id]});
function fixture() { return {sources: [
  {source_id: 'ue', source_kind: 'ue', source_version: 'v1', identity: {execution: identity('run-1'), target: identity('ue-1')}, events: [event('send')]},
  {source_id: 'bs', source_kind: 'base_station', source_version: 'v2', identity: {execution: identity('run-1'), target: identity('ue-1')}, events: [event('receive', 1110)]}
], clock_alignments: [{from_source: 'ue', to_source: 'bs', source_versions: {ue: 'v1', bs: 'v2'}, offset_ms: 100,
  uncertainty_ms: 2, valid_from_ms: 900, valid_to_ms: 1100, evidence_refs: ['fixture://clock-anchor']}]}; }
test('scoped identities and event keys match with bounded clock uncertainty', () => {
  const r = correlateLogs(fixture()); assert.equal(r.pairs[0].status, 'verified');
  assert.deepEqual(r.pairs[0].event_pairs[0].time.interval_ms, [8, 12]); assert.equal(r.graph_writes, 0); assert.equal(r.root_cause_confirmed, false);
});
test('same directory, capture and timestamps do not establish execution or UE identity', () => {
  const i = fixture(); for (const s of i.sources) s.identity = {collection: identity('same-directory')};
  const r = correlateLogs(i).pairs[0]; assert.equal(r.status, 'candidate'); assert.equal(r.event_pairs.length, 0);
});
test('different execution stays conflicting even when target matches', () => {
  const i = fixture(); i.sources[1].identity.execution = identity('run-2'); assert.equal(correlateLogs(i).pairs[0].status, 'conflicting');
});
test('shared base station results for another UE cannot join', () => {
  const i = fixture(); i.sources[1].identity.target = identity('ue-2'); assert.equal(correlateLogs(i).pairs[0].status, 'conflicting');
});
test('reused event key is ambiguous instead of nearest-timestamp matching', () => {
  const i = fixture(); i.sources[1].events.push(event('receive-2', 1111));
  const r = correlateLogs(i).pairs[0]; assert.equal(r.event_pairs.length, 0); assert.equal(r.ambiguous_keys.length, 1);
});
test('event identity can match without an aligned cross-source time difference', () => {
  const i = fixture(); i.clock_alignments = []; const r = correlateLogs(i).pairs[0];
  assert.equal(r.event_pairs.length, 1); assert.equal(r.event_pairs[0].time.status, 'unavailable');
});
test('changed source version invalidates an earlier alignment', () => {
  const i = fixture(); i.sources[1].source_version = 'v3'; assert.equal(correlateLogs(i).pairs[0].event_pairs[0].time.status, 'unavailable');
});
test('alignment outside its declared window cannot be reused', () => {
  const i = fixture(); i.clock_alignments[0].valid_to_ms = 999; assert.equal(correlateLogs(i).pairs[0].event_pairs[0].time.status, 'unavailable');
});
test('overlapping alignment claims remain ambiguous', () => {
  const i = fixture(); i.clock_alignments.push({...i.clock_alignments[0], offset_ms: 90});
  assert.equal(correlateLogs(i).pairs[0].event_pairs[0].time.status, 'ambiguous_alignment');
});
test('no counterpart is a result gap, not proof of absence', () => {
  const i = fixture(); i.sources[1].events = []; const r = correlateLogs(i).pairs[0];
  assert.equal(r.unmatched_event_ids[0].reason, 'no_counterpart_in_supplied_results'); assert.equal(r.status, 'verified');
});
test('namespace differences require a sourced and versioned target mapping', () => {
  const i = fixture(); i.sources[1].identity.target = {...identity('local-context-7'), namespace: 'ran-mapping'};
  assert.equal(correlateLogs(i).pairs[0].status, 'candidate');
  i.target_mappings = [{source_ids: ['ue', 'bs'], source_versions: {ue:'v1', bs:'v2'}, left_identity:i.sources[0].identity.target,
    right_identity:i.sources[1].identity.target, evidence_refs:['fixture://ue-context-mapping']}];
  assert.equal(correlateLogs(i).pairs[0].status, 'verified');
  i.target_mappings[0].source_versions.bs='stale'; assert.equal(correlateLogs(i).pairs[0].status, 'candidate');
});
test('unscoped keys, missing provenance and unversioned sources are not paired', () => {
  for (const mutate of [i=>delete i.sources[0].events[0].match_key.scope, i=>delete i.sources[0].events[0].key_evidence_refs,
    i=>delete i.sources[0].source_version, i=>delete i.sources[0].identity.target.evidence_refs]) {
    const i=fixture(); mutate(i); assert.equal(correlateLogs(i).pairs[0].event_pairs.length,0);
  }
});
test('unknown kinds, duplicate IDs and malformed timestamps are rejected', () => {
  for (const mutate of [i=>i.sources[0].source_kind='unknown', i=>i.sources[1].source_id='ue', i=>i.sources[0].events[0].timestamp_ms='1000']) {
    const i=fixture(); mutate(i); assert.throws(()=>correlateLogs(i));
  }
});
test('all shipped placeholders are blocked without making external calls', () => {
  const config = require('../references/access-bindings.json');
  assert(resolveBindings(config).every(b=>b.status==='blocked'));
});
test('ready config still requires host verification; fixture URLs never become executable', () => {
  const config={version:1,ue_log_query:{kind:'skill',status:'ready',name:'actual-ue-reader',contract_ref:'skills/actual-ue-reader/SKILL.md'}};
  const binding=resolveBindings(config)[0]; assert.equal(binding.status,'configured'); assert.equal(binding.host_verification_required,true);
  config.analysis_repository={kind:'repository',status:'ready',url:'https://example.invalid/code.git',ref:'main',index_path:'../index.json'};
  assert.equal(resolveBindings(config).at(-1).status,'blocked');
});
test('Wiki search and read resolve through one MCP server', () => {
  const config={version:1,wiki_search:{kind:'mcp',status:'ready',server:'wiki',tool:'search',contract_ref:'search-schema'},
    wiki_read:{kind:'mcp',status:'ready',server:'other',tool:'read',contract_ref:'read-schema'}};
  assert(resolveBindings(config).filter(b=>b.role.startsWith('wiki_')).every(b=>b.reasons.includes('wiki_must_use_one_mcp_server')));
  config.wiki_read.server='wiki';assert(resolveBindings(config).filter(b=>b.role.startsWith('wiki_')).every(b=>b.status==='configured'));
});
