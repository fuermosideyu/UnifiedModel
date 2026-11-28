#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const roles = ['ue_log_query', 'base_station_log_query', 'wiki_search', 'wiki_read', 'analysis_repository'];
function resolveBindings(config) {
  if (!config || config.version !== 1) throw new Error('Expected binding configuration version 1');
  return roles.map(role => {
    const binding = config[role];
    const expectedKind = role.endsWith('_log_query') ? 'skill' : role.startsWith('wiki_') ? 'mcp' : 'repository';
    const required = expectedKind === 'skill' ? ['name', 'contract_ref'] : expectedKind === 'mcp' ? ['server', 'tool', 'contract_ref'] : ['url', 'ref', 'index_path'];
    const reasons = [];
    if (!binding || binding.kind !== expectedKind) reasons.push('missing_or_wrong_kind');
    if (binding?.status !== 'ready') reasons.push('binding_not_ready');
    for (const field of required) if (typeof binding?.[field] !== 'string' || !binding[field].trim()) reasons.push('missing_' + field);
    if (binding && required.some(f => /example\.invalid|fixture:\/\//i.test(binding[f] || ''))) reasons.push('synthetic_reference');
    if (role.startsWith('wiki_') && config.wiki_search?.status === 'ready' && config.wiki_read?.status === 'ready'
      && config.wiki_search.server?.trim() !== config.wiki_read.server?.trim()) reasons.push('wiki_must_use_one_mcp_server');
    if (expectedKind === 'repository' && binding?.index_path && (/^(?:[a-z]:|[\\/])/i.test(binding.index_path) || binding.index_path.split(/[\\/]/).includes('..'))) reasons.push('index_path_outside_repository');
    return {role, status: reasons.length ? 'blocked' : 'configured', reasons, host_verification_required: true};
  });
}
module.exports = {resolveBindings};
if (require.main === module) {
  try { console.log(JSON.stringify({bindings: resolveBindings(JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))), external_calls: 0}, null, 2)); }
  catch (error) { console.error(String(error)); process.exitCode = 1; }
}
