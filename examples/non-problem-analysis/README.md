# Non-Problem Analysis Resource Model and Main Skill

中文：[非问题分析资源模型与主 Skill](README.zh-CN.md)

Workspace: `non-problem-analysis`; domain key: `non_problem`, displayed as 非问题分析. See the [resource/capability design](../../docs/en/architecture/non-problem-analysis.md).

v6 delegates problem types, fault categories, and standardized phenomena to the unified LLM Wiki instead of duplicating terms in UModel. UModel keeps knowledge/repository/script resources and a log resource type. The host starts the main analysis Skill directly.

## 1. Current structure

| Content | Count | Purpose |
|---|---|---|
| EntitySet | 4 | Knowledge base, analysis repository, diagnostic script, log resource type |
| EntitySetLink | 2 | Script implementation repository and unified knowledge reference |
| RunbookSet | 3 | Main Skill package, UE query capability, base-station query capability |
| RunbookLink | 4 | Main log analysis, conditional UE/base-station queries, script guidance |
| Placeholder resource entities | 3 | One Wiki, one repository, one script |
| Resource relationship instances | 2 | Script implementation and knowledge reference |
| Log instances | 0 | Supply locations at analysis time without preregistration |
| Online query assertions | 24 | Retired terms, type-level discovery, transient paths without writes, resource relationships, new Skill |

The internal key `non_problem.log_source` remains stable; its display name is now “Log resource type.” It defines input fields and query bindings, not a mandatory log registry. The seven old synthetic logs were removed and are no longer seeded. Unknown or real log records are outside that cleanup scope.

Ticket, problem, case, cause, investigation, attribution, and evidence entities are not restored. Retrieve classification, phenomena, cases, and mechanisms from the same Wiki. Check script applicability against Wiki/repository contracts rather than infer it from directories.

## 2. Per-analysis input

For example: “The connection step failed; UE logs are at A, base-station logs at B.”

The main Skill calls the existing readers separately, verifies execution, target UE, clocks, and events in the session, then retrieves knowledge and selects checks. Pass locations directly as query arguments without EntityStore registration. Save locations, versions, and evidence locators in ordinary reports when continuation or delivery is needed.

Method discovery also accepts unregistered input:

```json
{"query":".entity_set with(domain='non_problem', name='non_problem.log_source') | entity-call list_skills()","entity_data":{"header":["source_kind","raw_path"],"data":[["ue","location supplied for this analysis"]]}}
```

`entity_data` is query context and is not automatically persisted. Discovery works without entity instances; the main Skill still starts directly.

## 3. One external configuration

Keep the existing [main Skill](../../skills/non-problem-analysis/SKILL.md) and [binding file](../../skills/non-problem-analysis/references/access-bindings.json). External entries remain placeholders as requested; this revision does not change their values:

- `ue_log_query` / `base_station_log_query`: actual Skill names and contract locations.
- `wiki_search` / `wiki_read`: actual search/read tools on the same MCP server.
- `analysis_repository`: repository URL, ref, and repository-relative index path.
- Set `status=ready` after checking actual contracts. `configured` does not mean connectivity was verified.

```bash
node skills/non-problem-analysis/scripts/resolve-bindings.cjs skills/non-problem-analysis/references/access-bindings.json
node skills/non-problem-analysis/scripts/correlate-logs.cjs /path/to/normalized-results.json
```

The embedded package does not copy mutable bindings; `binding_ref` resolves the same host-owned file. The correlation helper only processes reader results: no raw-log reads, external calls, or cause confirmation. See [access.md](../../skills/non-problem-analysis/references/access.md) and [log-correlation.md](../../skills/non-problem-analysis/references/log-correlation.md).

## 4. Generate, migrate, and check

From the repository root, with the existing UModel service and Node.js built-in fetch:

```bash
node examples/non-problem-analysis/build-pack.mjs
node examples/non-problem-analysis/validate.mjs --offline
node --test examples/non-problem-analysis/migrate.test.mjs skills/non-problem-analysis/tests/contracts.test.cjs
node examples/non-problem-analysis/migrate.mjs
node examples/non-problem-analysis/migrate.mjs --apply
node examples/non-problem-analysis/validate.mjs --seed
node examples/non-problem-analysis/validate.mjs
```

The builder generates v6 from the immutable [v5 snapshot](validation/resources-v5-before.json) and current Skill sources. Migration is dry-run by default; `--apply` modifies the existing workspace. It retires 7 model definitions, 4 synthetic classification/phenomenon records, 7 explicitly listed synthetic log records, and 5 dependent relationships, preserving the 3 resource placeholders and their 2 relationships.

Validate the complete desired model through the public API first. Retirement is restricted to unchanged synthetic records in the explicit scope. Real records, unknown dependencies, or concurrent modifications stop the migration. Three-way merging preserves unrelated fields. Each application snapshots/rechecks before mutation and verifies preservation afterwards. Requests are not one transaction; inspect failure reports before recovery rather than blindly retrying.

Use `--url` for the service and `--report` for a separate report. The migration target is fixed to `non-problem-analysis`. Ordinary `--seed` only adds missing resource placeholders, never deletes data or restores log samples. Repetition should produce zero writes.

Later main-Skill source upgrades require regeneration and an explicit versioned migration; do not overwrite historical snapshots to bypass conflicts. Default quickstart, service core, and Web UI are outside this revision.

## 5. Verification evidence

- [Current migration report](validation/resource-migration.json): actual changes, read-back, and preservation.
- [Online query report](validation/latest.json): 24 query and method-discovery assertions.
- [Replay report](validation/resource-replay.json): zero migration writes.
- [Offline report](validation/offline.json): model, fields, references, and fixture consistency.

v4/v5 `capability-migration*.json`, `replay.json`, old screenshots, and earlier reports are historical evidence only. The model uses the public element-batch API rather than single-element YAML import. Reports preserve advisory schema warnings for display extensions and experimental Skill fields.

Real reader Skills, Wiki MCP, and repository access remain unconnected. Model/synthetic validation does not establish real retrieval or causal-analysis success.
