# Non-Problem Analysis: Resource and Capability Model

中文：[非问题分析：资源与能力模型](../../zh/architecture/non-problem-analysis.md)

Date: 2026-11-27. Workspace: `non-problem-analysis`; domain display name: 非问题分析; internal identifier: `non_problem`.

Start the `non-problem-analysis` Skill directly in the host with observations, log locations, and an optional external ticket reference. UModel maintains resource types, external entries, and method discovery. Classifications, phenomena, cases, and mechanisms belong to the unified Wiki. Current sources, evidence, hypotheses, and checks stay in the session; no ticket or problem entity is required.

## 1. A concrete example

The user provides: “The connection step did not complete; UE logs are at A and base-station logs at B.”

1. Call the actual bound UE and base-station query Skills separately for source summaries and bounded records. Do not assume base-station logs are Excel.
2. If both sources refer to execution R1 and target UE U1 with retrievable provenance, associate their analysis scope. Directory proximity or similar timestamps are insufficient.
3. Within that scope, match events using scoped transaction keys, message direction, and other fields supported by the actual contracts. Preserve duplicate/retransmission ambiguity instead of selecting the nearest timestamp.
4. With trustworthy shared anchors, retain clock offset, validity window, and uncertainty. Without them, inspect separate timelines but do not calculate a reliable cross-source duration.
5. Search cases and mechanisms through one Wiki MCP, propose explanations, and select applicable repository checks. Record support, refutation, or uncertainty. Script failure and zero matches do not rule out a cause.
6. Return observations, source locations, candidate states, coverage gaps, and next steps. Insufficient evidence remains undetermined; the last candidate is not automatically the root cause.

This is an illustrative method, not an executed real-log analysis. “Non-problem” names the scenario; it does not predetermine ownership or exclude a UE defect.

## 2. Workspace objects

| Type | Model responsibility | Excluded responsibility |
|---|---|---|
| `knowledge_base` | One unified LLM Wiki entry | Duplicating case/mechanism content or one node per page |
| `code_repository` | A binding index for the analysis repository | Git-managed code, dependencies, or revision history |
| `diagnostic_script` | An independently selectable check reusable across categories | An execution record or causal assertion |
| `log_source` | Log resource type describing UE/base-station inputs and query bindings | Actual paths that must be registered before analysis |

Problem types, fault categories, standardized phenomena, cases, and cause entries all remain in the same LLM Wiki without duplicate UModel terms. One entry does not erase that distinction; reads retain page IDs, revisions, and section locations. Code organization by fault object/name helps discovery, but directories do not automatically define entities or applicability.

The previous migration removed `issue`, `case`, and `root_cause`. This revision also removes `problem_type`, `fault_category`, `phenomenon`, and their dependent links. Do not introduce `problem`, `analysis`, `attribution`, `evidence`, or hypothesis entities. An external ticket is an optional read-only source; its historical assessment is not automatically a verified current fact.

```mermaid
flowchart LR
  DS[Diagnostic script] -->|implemented in| REPO[Analysis repository]
  DS -->|references| KB[Unified LLM Wiki]
  LOG[Log resource type: locations supplied at runtime] -->|binds| MAIN[Main analysis Skill]
  LOG -->|UE condition| UE[UE query capability]
  LOG -->|base-station condition| BS[Base-station query capability]
  DS -->|binds| MAIN
```

These edges describe resource references and capability bindings, not causality. The main Skill starts directly without traversing an instance first.

## 3. Associating logs

Keep four separate results. An assumption at one level cannot repair missing evidence at another.

| Level | Required basis | When missing |
|---|---|---|
| Execution/collection scope | Namespaced, sourced execution identity; collection metadata helps find candidates | `candidate`; the same directory or collection ID does not confirm one execution |
| Target UE | The same analyzed UE/connection context, or a sourced mapping pinned to source versions | Preserve candidates/conflicts; UE device ID need not equal base-station device ID |
| Clock | Time basis, timezone, units, shared anchors, offset, uncertainty, and validity window | Keep separate timelines; no cross-source time difference |
| Event | Scoped matching keys and original locations within a confirmed execution/target scope | Duplicate keys remain ambiguous; a missing counterpart does not prove an event never occurred |

Scope states are `verified`, `candidate`, and `conflicting`. Directory hints cannot override conflicting execution/target identities in the same namespace; differing namespaces require explicit mapping. One execution can span several collections, so collection IDs need not match.

The [correlate-logs.cjs](../../../skills/non-problem-analysis/scripts/correlate-logs.cjs) helper consumes structured, normalized results already obtained by the query Skills. It reads no raw logs, makes no external calls, writes no graph records, and confirms no cause. See the [input contract](../../../skills/non-problem-analysis/references/log-correlation.md).

Clock conversion is `target_time = source_time + offset_ms`. The output difference interval includes `uncertainty_ms`; it is not automatically network latency. Changed source versions, out-of-window anchors, or multiple applicable alignments invalidate reuse. Real reader contracts own timezone, rollover, and date normalization; nearest timestamps are not a substitute.

Runtime input or query-result fields `collection_ref`, `execution_ref`, and `device_ref` narrow scope rather than prove association. The workspace no longer preloads log instances; the seven old synthetic log records were removed. Actual locations go directly to the query Skills. Current `association_status` and grounds stay in the session/report, not as permanent log-file properties.

## 4. Query Skills and one binding file

Reuse the existing UE and base-station query Skills. The main Skill no longer plans a new Excel reader. `base_station_excel` remains a compatible source-kind value. Old synthetic log records remain only in historical snapshots; compatibility does not establish a real capability.

Actual names/paths are not yet supplied, and the user explicitly requested placeholders. Edit only [access-bindings.json](../../../skills/non-problem-analysis/references/access-bindings.json):

| Role | Fields to fill |
|---|---|
| `ue_log_query` | `name`, `contract_ref`, `status` |
| `base_station_log_query` | `name`, `contract_ref`, `status` |
| `wiki_search` / `wiki_read` | The same `server`; actual `tool`, `contract_ref`, and `status` for each operation |
| `analysis_repository` | `url`, `ref`, `index_path`, `status` |

Set `status=ready` after filling real values and checking contracts. `configured` only means sufficient fields; the host still verifies installation, versions, permissions, and connectivity. Placeholders, empty names, and synthetic URLs cannot execute. Continue independent branches when one dependency is unavailable.

Model keys `query-ue-logs` / `query-base-station-logs` are capability identifiers, not invented installed Skill names. Filter UE by `source_kind='ue'`, and base-station by `base_station` or legacy `base_station_excel`. Discovery without context is not authorization or source-side selection.

The embedded package does not copy mutable binding values. Its `binding_ref` resolves to the same host-owned file, avoiding stale model copies. Missing configuration is reported explicitly. `execution_enabled` is host-convention metadata, not a UModel execution switch.

## 5. Hypotheses and script execution

Maintain `sources[]`, `observations[]`, `hypotheses[]`, `checks[]`, and gaps in the session. Resource/script indexes can be queried, classification knowledge is retrieved from the Wiki, and log paths are supplied for the current call without EntityStore writes. Save ordinary `context.json`, `evidence.jsonl`, or `report.md` artifacts only for continuation or requested delivery; the host owns access scope and retention.

Each candidate records its explanatory target, basis, prerequisites, support, counterevidence, uncertainty, and next discriminating check. Select checks by discrimination, cost, and available material instead of mechanically traversing a fixed list. One check can affect several candidates, with separate interpretations. Candidates can be added, coexist, or all remain undetermined.

Before execution, pin repository, resolved commit, relative entry point, input/output contracts, applicable categories, dependencies, and side effects. Model indexes do not replace repository contracts. A path rename should not change business identity; one script can apply to multiple Wiki categories, with grounds in the Wiki or repository contract rather than duplicate UModel classification edges. Empty placeholder entries cannot execute. Without an applicable script, manual evidence review remains valid.

- Distinguish successful, partial, zero-match, missing, inaccessible, unsupported, and parsing-error reads. Retain predicates, coverage, pagination/truncation, and unparsed regions.
- Candidates are supported, refuted, or undetermined. Refutation requires applicable premises and adequate coverage; an exception, `false`, or zero matches alone is insufficient.
- Confirmation requires sufficient evidence for the explanatory target and explicit causal role/boundaries. Elimination to one candidate is insufficient.
- Preserve source assessments from logs, tickets, and Wiki pages. Analysis does not publish knowledge; new cases/cause entries still require independent review.

Source or script revision changes invalidate affected associations, checks, and conclusions. Reuse requires sufficiently established source identity; path plus modification time is weak identity. See the [analysis contract](../../../skills/non-problem-analysis/references/analysis-contract.md).

## 6. UModel boundaries and implementation

Model definitions and runtime entities are separate layers. UModel can receive changing runtime data without requiring a new business instance before every analysis. This design reads through public `.umodel`, `.entity`, and `.topo`; type-level `entity-call list_skills()` discovers methods. Temporary `entity_data` has table shape `{header:[...],data:[[...]]}` and is not automatically persisted.

Query Service remains the public read path. AgentGateway exposes metadata and capabilities without executing host Skills. Log queries, Wiki MCP calls, and repository execution belong to the host, coordinated by the main Skill. No new query source or internal API bypass is introduced.

- [Main Skill](../../../skills/non-problem-analysis/SKILL.md): direct entry, binding resolution, association, and hypothesis checks.
- [Model/query package](../../../examples/non-problem-analysis/README.md): 13 model elements, 3 placeholder resource entities, 2 resource relations, and 24 query assertions, with no log instances.
- [Builder](../../../examples/non-problem-analysis/build-pack.mjs): generates v6 from the immutable v5 baseline and current Skill sources without service writes.
- [Migration](../../../examples/non-problem-analysis/migrate.mjs): dry-run by default; explicit application snapshots and validates the result before scoped updates, then verifies read-back.

Migration refuses to retire unknown, non-synthetic, or baseline-modified records. Three-way merging preserves unrelated fields/catalog items and stops on conflicts. Writes are not a database transaction; failures capture current state, and recovery must inspect that report rather than blindly retry. Ordinary `validate.mjs --seed` is additive and does not retire records.

## 7. Acceptance and remaining work

Local contracts cover association, clocks, ambiguity, version invalidation, placeholder bindings, and migration protection. Public validation and online query replay verify the model. Current evidence is the [migration report](../../../examples/non-problem-analysis/validation/resource-migration.json), [online query report](../../../examples/non-problem-analysis/validation/latest.json), and actual command output. Older reports remain historical baselines.

Real integration requires bindings and authorized sanitized material: both query Skills, different UEs within one execution, cross-execution cases, duplicate keys/retransmissions, unavailable alignment, partial coverage, exact Wiki references, and pinned script contracts/side effects. Passing placeholder and synthetic tests do not prove real retrieval. No script code or cause is fabricated for the unavailable repository.

After real connection, validate the observation → two-sided evidence → knowledge/script checks → traceable conclusion flow. Log paths, ticket IDs, and categories never impose prior graph registration.
