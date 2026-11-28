#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const nonempty = x => typeof x === 'string' && !!x.trim();
const refs = x => Array.isArray(x) && x.length > 0 && x.every(nonempty);
const identityKey = x => x && nonempty(x.namespace) && nonempty(x.value) ? JSON.stringify([x.namespace, x.value]) : null;
const evidencedIdentity = x => identityKey(x) && refs(x.evidence_refs);
const side = source => source.source_kind === 'ue' ? 'ue' : ['base_station', 'base_station_excel'].includes(source.source_kind) ? 'base_station' : null;

function compareIdentity(a, b) {
  if (!evidencedIdentity(a) || !evidencedIdentity(b)) return 'unknown';
  if (a.namespace !== b.namespace) return 'unknown';
  return a.value === b.value ? 'verified' : 'conflicting';
}
function versionsMatch(record, left, right) {
  return nonempty(left.source_version) && nonempty(right.source_version)
    && record.source_versions?.[left.source_id] === left.source_version
    && record.source_versions?.[right.source_id] === right.source_version;
}
function mappedTarget(left, right, mappings) {
  return mappings.some(m => Array.isArray(m.source_ids) && m.source_ids.length === 2
    && m.source_ids[0] === left.source_id && m.source_ids[1] === right.source_id
    && versionsMatch(m, left, right) && refs(m.evidence_refs)
    && identityKey(m.left_identity) !== null && identityKey(m.right_identity) !== null
    && identityKey(m.left_identity) === identityKey(left.identity?.target)
    && identityKey(m.right_identity) === identityKey(right.identity?.target));
}
function eventKey(event) {
  const key = event.match_key;
  if (!key || ![key.namespace, key.scope, key.value].every(nonempty) || !refs(event.key_evidence_refs)) return null;
  return JSON.stringify([key.namespace, key.scope, key.value]);
}
function validateSource(source) {
  assert(nonempty(source.source_id), 'Each source needs source_id');
  assert(side(source), 'Unsupported source_kind: ' + source.source_kind);
  assert(source.events === undefined || Array.isArray(source.events), 'events must be an array');
  const ids = new Set();
  for (const e of source.events || []) {
    assert(nonempty(e.event_id) && nonempty(e.locator), 'Events require event_id and locator');
    assert(!ids.has(e.event_id), 'Duplicate event_id in source ' + source.source_id); ids.add(e.event_id);
    assert(e.timestamp_ms === undefined || Number.isFinite(e.timestamp_ms), 'timestamp_ms must be a finite number');
  }
}
function timeDifference(a, b, left, right, alignments) {
  const candidates = alignments.filter(c => c.from_source === left.source_id && c.to_source === right.source_id
    && versionsMatch(c, left, right) && refs(c.evidence_refs)
    && [c.offset_ms, c.uncertainty_ms, c.valid_from_ms, c.valid_to_ms].every(Number.isFinite)
    && c.uncertainty_ms >= 0 && c.valid_from_ms <= c.valid_to_ms
    && Number.isFinite(a.timestamp_ms) && Number.isFinite(b.timestamp_ms)
    && a.timestamp_ms >= c.valid_from_ms && a.timestamp_ms <= c.valid_to_ms);
  if (candidates.length !== 1) return {status: candidates.length > 1 ? 'ambiguous_alignment' : 'unavailable'};
  const c = candidates[0], delta = b.timestamp_ms - (a.timestamp_ms + c.offset_ms);
  return {status: 'aligned', delta_ms: delta, interval_ms: [delta - c.uncertainty_ms, delta + c.uncertainty_ms], evidence_refs: c.evidence_refs};
}
function correlatePair(left, right, input) {
  const collection = compareIdentity(left.identity?.collection, right.identity?.collection);
  const execution = compareIdentity(left.identity?.execution, right.identity?.execution);
  let target = compareIdentity(left.identity?.target, right.identity?.target);
  const targetMapped = mappedTarget(left, right, input.target_mappings || []);
  // An explicit mapping can bridge different namespaces, but must not conceal a conflict within one namespace.
  if (target === 'unknown' && targetMapped) target = 'verified';
  const status = execution === 'conflicting' || target === 'conflicting' ? 'conflicting'
    : execution === 'verified' && target === 'verified' ? 'verified' : 'candidate';
  const result = {source_ids: [left.source_id, right.source_id], source_versions: [left.source_version || null, right.source_version || null],
    status, collection, execution, target, target_mapping_used: target === 'verified' && targetMapped,
    event_pairs: [], unmatched_event_ids: [], ambiguous_keys: [], gaps: []};
  if (execution !== 'verified') result.gaps.push('execution_not_verified');
  if (target !== 'verified') result.gaps.push('target_not_verified');
  if (collection === 'conflicting') result.gaps.push('different_collections');
  if (!nonempty(left.source_version) || !nonempty(right.source_version)) result.gaps.push('source_version_missing');
  if (status !== 'verified' || result.gaps.includes('source_version_missing')) return result;
  const groups = [new Map(), new Map()];
  [left, right].forEach((s, i) => {
    for (const event of s.events || []) {
      const key = eventKey(event);
      if (!key) { result.unmatched_event_ids.push({source_id: s.source_id, event_id: event.event_id, reason: 'no_scoped_key'}); continue; }
      if (!groups[i].has(key)) groups[i].set(key, []);
      groups[i].get(key).push(event);
    }
  });
  for (const key of new Set([...groups[0].keys(), ...groups[1].keys()])) {
    const a = groups[0].get(key) || [], b = groups[1].get(key) || [];
    if (a.length > 1 || b.length > 1) {
      result.ambiguous_keys.push({match_key: JSON.parse(key), left_event_ids: a.map(e => e.event_id), right_event_ids: b.map(e => e.event_id)});
    } else if (a.length === 1 && b.length === 1) {
      result.event_pairs.push({left_event_id: a[0].event_id, right_event_id: b[0].event_id,
        locators: [a[0].locator, b[0].locator], match_key: JSON.parse(key),
        time: timeDifference(a[0], b[0], left, right, input.clock_alignments || [])});
    } else {
      for (const [events, source] of [[a, left], [b, right]]) for (const e of events)
        result.unmatched_event_ids.push({source_id: source.source_id, event_id: e.event_id, reason: 'no_counterpart_in_supplied_results'});
    }
  }
  return result;
}
function correlateLogs(input) {
  assert(input && Array.isArray(input.sources), 'sources must be an array');
  for (const key of ['target_mappings', 'clock_alignments']) assert(input[key] === undefined || Array.isArray(input[key]), key + ' must be an array');
  input.sources.forEach(validateSource);
  assert.equal(new Set(input.sources.map(s => s.source_id)).size, input.sources.length, 'Duplicate source_id');
  const ue = input.sources.filter(s => side(s) === 'ue'), bs = input.sources.filter(s => side(s) === 'base_station');
  assert(ue.length * bs.length <= 100, 'Narrow the selected sources before comparing more than 100 pairs');
  return {pairs: ue.flatMap(a => bs.map(b => correlatePair(a, b, input))),
    gaps: [...(!ue.length ? ['ue_source_missing'] : []), ...(!bs.length ? ['base_station_source_missing'] : [])],
    external_calls: 0, graph_writes: 0, root_cause_confirmed: false};
}
module.exports = {correlateLogs, compareIdentity};
if (require.main === module) {
  try { console.log(JSON.stringify(correlateLogs(JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))), null, 2)); }
  catch (error) { console.error(String(error)); process.exitCode = 1; }
}
