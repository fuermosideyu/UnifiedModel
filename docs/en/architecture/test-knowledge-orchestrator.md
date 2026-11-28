# Test Knowledge Orchestrator Design

中文：[测试知识检索编排设计](../../zh/architecture/test-knowledge-orchestrator.md)

Date: 2026-11-28\
Target workspace: `knowledge-map`; domain: `知识地图`\
Status: the shared access collection has been migrated into the local knowledge-map workspace. The retrieval Skill includes repository access and on-demand tool setup; source code and the OpenCode installation are verified separately. It is not included in the published plugin. External connections remain placeholders; no real repository acquisition or external retrieval has run.

The workspace and four resource groups below belong to this knowledge-map design. They are not bundled quickstart data. Confirm that the target environment contains the relevant models and resources before use.

**A Skill can instruct the host to acquire a missing repository automatically.** The host first reuses a suitable local checkout. When none exists and host policy permits acquisition, it fetches the repository into its own cache and reads `codedoc/`. The shared map does not require every user's local paths.

## 1. A concrete query

Suppose the user asks: “Explain a test case's initialization flow and check the manual constraints of its AT commands.” With a real repository URL, manual Skill, and access configured:

1. Identify two tasks: explain code behavior and verify manual constraints.
2. Query the map for “用例代码仓知识” and “NV / AT / MML 知识库”.
3. Follow “存放于” to “用例代码仓” and obtain its URL and repository-root-relative `codedoc/` path.
4. Resolve a local checkout or acquire a suitable version into the host cache; record the actual commit.
5. Search and read the relevant documents, extracting actual commands and applicability conditions.
6. Load the host's manual-retrieval Skill and retrieve evidence for those commands and conditions.
7. Return the explanation, constraints, evidence, disagreements, and remaining gaps.

Step 6 depends on step 5. Run independent retrievals concurrently only when the question requires them, rather than querying every library.

The initial catalog still lacks a real repository URL and manual Skill name. That state supports discovery and planning, not a claim that this example has executed.

## 2. One entry Skill with access-specific routes

Use the display name **测试知识检索编排** and machine name `test-knowledge-orchestrator` for knowledge queries across test design, development, and execution. Domain, business entity, and relationship names remain Chinese; technical identifiers follow host conventions.

```mermaid
flowchart TD
  A[用户问题] --> B[识别意图与约束]
  B --> C[查询 UModel 知识地图]
  C --> D[选择资源并生成检索计划]
  D --> E[解析宿主实际能力]
  E --> F[调用 MCP 工具]
  E --> G[加载宿主 Skill]
  E --> H[定位代码仓副本]
  E --> I[调用来源的查询读取能力]
  H --> J{版本合适的副本是否存在}
  J -->|存在| K[读取 codedoc]
  J -->|不存在| L[按策略获取到宿主缓存]
  L --> K
  F --> M[读取依据并归并证据]
  G --> M
  K --> M
  I --> M
  M --> N[回答与覆盖缺口]
```

The entry Skill must be discoverable by the host before querying UModel. It must not depend on finding itself in the map to start. Resource-specific Skills can still be discovered through RunbookSet name declarations.

The first version does not need separate Skills for intent detection, selection, and planning. Repository resolution, on-demand acquisition, and document reading are a branch within `test-knowledge-orchestrator`, with detailed rules in its reference file. Do not define, register, or install a separate repository-access Skill.

## 3. Ownership

| Layer | Responsibility | Boundary |
|---|---|---|
| UModel map | Resources, topics, provenance, storage relationships, and access declarations | Does not acquire repositories, proxy external MCP servers, or perform RAG question answering |
| Knowledge retrieval Skill | Intent decomposition, resource selection, task planning, routing, failures, and evidence | Host instructions, not a new resident service |
| Host Agent | Skill loading, tool resolution and invocation, local bindings, task state | Actual schemas, credentials, and permissions are authoritative |
| MCP / RAG Skill / API / Git and file tools | Concrete retrieval, reading, and repository acquisition | Accept only their own contract-defined arguments |

The retrieval plan is a host task plan. UModel's native metric/log storage plans are a different capability; they do not provide the whole Wiki/RAG/graph/repository orchestration.

Reuse the query guidance in [umodel-query](../../../skills/umodel-query/SKILL.md). This draft does not change existing Skills' execution semantics.

### 3.1 Where the inline-file requirement comes from

[umodel-skill-runner](../../../skills/umodel-skill-runner/SKILL.md) is host execution guidance, not a general Skill engine inside the UModel service. Its sixth step requires non-empty `files[].SKILL.md`; its failure rules stop when inline instructions are missing.

Consequently, it stops on a name-only declaration even if the target Skill is already installed in the host. It has no branch for loading that host installation. This is a mismatch between that runner's contract and this design.

The current [Skill schema](../../../schemas/includes/skill_config.schema.yaml) requires `name`, `display_name`, and `description`, but not `files`. The query executor's [relatedSkillsForEntitySet](../../../internal/query/executor.go) does not require inline files to return a declaration. The runner's restriction must not be presented as a UModel requirement to store Skill implementation files.

This design resolves names in the host. A later general-runner extension could explicitly distinguish host-installed and inline implementations with clear selection rules. That mismatch does not require an EntitySet or RunbookSet model change.

### 3.2 Migrating three legacy definitions to one shared set

`runbook_set` is a framework model kind. Named collections are model definitions; their Skill/Toolkit entries are configuration declarations, not runtime business entities.

The three legacy access-guidance sets have been consolidated into one “知识访问指引” RunbookSet. Knowledge bases and knowledge sources each attach through their own RunbookLink. Case, graph, and manual bindings select concrete entries; repository knowledge uses repository files. The local-manual source was removed, and topics remain test design, test development, and test execution. BPCS and the repository now share the knowledge-source type, retaining logical resource IDs and the `codedoc/` storage relation.

The set contains three MCP Toolkits for case Wiki, test-design graph, and original BPCS tickets. Its two Skill entries are the manual-retrieval declaration and inline “工具查找安装指引”; the latter is workspace guidance, not a knowledge-retrieval target. The host starts `test-knowledge-orchestrator` directly, including its repository-file workflow. Neither the orchestrator nor its repository branch is declared as a Skill in this set.

RunbookLink still filters whole sets. Binding resolution and host execution select individual entries; native `list_skills` can return detail for explicit IDs. Capability declarations are reusable, and the set count need not match the knowledge-base count.

The authoritative catalog is [catalog.json](../../../examples/knowledge-map/catalog.json), with [workspace.cjs](../../../examples/knowledge-map/workspace.cjs) as the migration entry. Earlier files in the user-directory package remain historical artifacts, not the update entry for this workspace.

### 3.3 Evaluation of three grouping options

| Option | Benefit | Limitation | Assessment |
|---|---|---|---|
| Group by business resources such as cases, graph, and manuals | Clear current bindings and incremental integration | Reusable rules may be duplicated under business names; real contracts do not yet establish independent boundaries | Suitable for access placeholders, not a fixed taxonomy |
| Group as LLM Wiki retrieval, graph access, and RAG retrieval | Closer to retrieval strategies and reusable when their procedures differ | Mixes content organization and retrieval service patterns; categories overlap and do not cover every file-access path | Useful as composable strategy labels or guidance names, not mutually exclusive subtypes |
| One “知识访问能力” set for everything | Unified high-level purpose and calling intent | A set containing several dedicated entries requires extra host resource resolution/filtering; a shared name does not unify contracts | Useful as an upper-level concept; a single concrete RunbookSet depends on actual entries |

In this design, LLM Wiki denotes knowledge preparation/organization; a graph denotes relationship-based organization and query capabilities; RAG denotes a service pattern in which retrieved content contributes to generated answers. These dimensions can combine. Microsoft GraphRAG is a public example of graphs used for RAG: `https://microsoft.github.io/graphrag/`. RAG flow reference: `https://learn.microsoft.com/en-us/azure/foundry/concepts/retrieval-augmented-generation?view=foundry-classic`. Resources may still use MCP, a Skill, or file tools; content labels do not determine the access protocol.

**Recommendation: unify the high-level knowledge-access responsibility while separating resource properties, retrieval guidance, and concrete bindings.** “知识访问能力” is a design concept here, not a new UModel kind or a default new capability EntitySet.

- Resource properties describe the knowledge, its organization, and applicability.
- Reusable guidance describes retrieval, evidence reading, and result handling; use RunbookSet where managing that guidance provides value.
- Concrete bindings identify the host Skill/MCP tool or repository path for the resource, including required selection parameters.

For example, a case Wiki and manuals may share guidance if they truly reuse one retrieval Skill and evidence-reading procedure with different collection parameters. If one returns source passages and another only a generated answer with a different verification procedure, separate guidance may be warranted. A graph supporting both content search and relationship traversal can reuse search guidance and add relation-exploration guidance rather than choosing one exclusive category for the whole library.

A single RunbookSet can contain multiple concrete Skill/Toolkit declarations, with resource bindings selecting applicable entries. Current RunbookLink filtering selects whole sets; without `skill_ids`, `list_skills` enumerates every named Skill in matched sets. The query implementation supports explicit `skill_ids` filtering but does not infer those IDs from knowledge-base properties; the host must first resolve the resource bindings. Read Toolkit declarations through `.umodel`, then locate the tools identified by the bindings.

Declaring only the generic orchestrator in the set and storing all dedicated capabilities in entity fields is workable, but reduces the role of RunbookSet in describing actual access capabilities. This section revises that earlier recommendation to multiple access declarations with separate retrieval orchestration. The three legacy definitions have been migrated together with collection contents, binding fields, reading rules, and verification.

### 3.4 Current implementation

**Use one “知识访问指引” RunbookSet for external MCP/Skill declarations; `test-knowledge-orchestrator` orchestrates in the host and directly handles repository files.** Case, graph, and manual bindings reference applicable entries, while repository-file bindings store the repository reference, relative path, and status. This applies to the current four knowledge-resource groups, not every future operational workflow.

| Element | Recommended target |
|---|---|
| “知识库” EntitySet | Retain the existing type and four knowledge-base entities |
| RunbookSet | One, named “知识访问指引”, containing actual access declarations in `skills` and `toolkits` |
| “知识来源” EntitySet | Specific business systems, document platforms, and repositories, distinguished by source kind without duplicating objects |
| RunbookLink | Two set-level bindings: knowledge bases and knowledge sources attach to the same “知识访问指引”; neither replaces per-resource selection |
| Concrete access bindings | Knowledge bases and sources own `access_bindings`; MCP/Skill references set entries, repository files identify mode/location, and source bindings may be empty without inventing capabilities |
| Retrieval orchestration | The host directly discovers `test-knowledge-orchestrator` for resource selection, planning, dispatch, and evidence synthesis; this set does not declare it as a resource-access entry |
| Repository knowledge binding | Use `access_mode=repository_files` with the separate repository entity and relative `codedoc/` path; orchestration directly uses host Git/file tools without another Skill |
| Host-private configuration | Local paths, connection-alias resolution, cache root, credentials, and actual available tools |
| Tool connection and installation information | Toolkit `configs.connection` stores complete non-secret connection metadata; `configs.installation` stores dedicated setup instructions; Skill declarations store package URLs, versions, and instructions; credentials remain host references |
| Workspace tool discovery/setup guide | `workspace-tool-setup` in the same RunbookSet, read directly; provides a shared platform and prompt when dedicated setup information is insufficient |

`access_bindings` is a declared JSON-array business field on the “知识库” and “知识来源” EntitySets, not a new entity category or built-in UModel routing feature. MCP/Skill bindings identify operations, RunbookSet entries, tool names where needed, resource selectors, and status. Repository-file bindings use `access_mode=repository_files` without set/entry references; they contain operations, repository references, relative paths, and status. Maintain external declarations in the set and repository handling within the retrieval Skill. Construct actual arguments from the host tool schema and keep credentials in the host.

| Knowledge base | Access entry | Resource-specific binding |
|---|---|---|
| Non-problem cases | Case-access Toolkit with MCP search, read, and other tool declarations | Collection and applicability selectors |
| Test-design graph | Graph-access Toolkit with query tool declarations | Graph and query-scope selectors |
| NV / AT / MML | Manual-retrieval Skill name, display name, and purpose | Manual collection and version selectors |
| Repository knowledge | Repository-file branch within `test-knowledge-orchestrator`, with no separate Skill declaration | Repository source reference, relative path, and version requirements |

Each knowledge base needs explicit access bindings, but not necessarily its own Skill or Toolkit. Multiple knowledge bases can reuse a capability, and one knowledge base can bind several capabilities for search, reading, and relationship queries. Entries are configuration declarations, not runtime business entities underneath a RunbookSet; MCP tools need not be wrapped as Skills solely for uniformity. LLM Wiki, graph, and RAG remain content-organization or retrieval-service properties.

Execution: the host loads `test-knowledge-orchestrator` → queries and selects knowledge bases → reads resource bindings → resolves the entry by access mode → obtains and combines evidence. Resolve Skill bindings through the linked RunbookSet to native Skill IDs and narrow results with `list_skills([skill_id], true)`; locate MCP tools inside Toolkit declarations returned by `.umodel`; for repository files, verify the source, storage relation, and path, then follow this Skill's repository reference. Empty, placeholder, dangling, or mismatched bindings block that resource rather than making other entries valid alternatives or recursively invoking the orchestrator.

This design preserves concrete capability declaration and discovery in UModel while keeping cross-source orchestration in the host. It still requires reference validation and host selection by resource; RunbookLink does not automatically filter individual entries. If entity context alone must make Query Service return only applicable entries, extend the native entry-selection contract or split sets by applicability. Do not claim that the current set-level link already provides that behavior.

Declarations, resource bindings, and review examples are generated from one catalog. There are 3 EntitySets, 3 EntitySetLinks, 1 RunbookSet, and 2 RunbookLinks: 9 model definitions, 9 entities, and 8 relations. The graph covers design, repository knowledge covers development, cases cover execution, and NV / AT / MML covers development and execution; initial new classifications remain proposed. Host installation is verified separately; actual MCP/manual/repository access is still unconnected.

### 3.5 Knowledge sources and access operations

“知识来源” represents a source role; business systems, document platforms, and repositories are source kinds. BPCS retains `resource_id=system:bpcs`, and the repository retains `resource_id=source:testcase-repository`. Do not duplicate an object under two source categories. Native entity addresses migrate with the type, and connected edges are redirected.

“来源于” denotes provenance; “存放于” denotes content location. A repository can play both roles. Individual tickets, document passages, and source files remain retrieval evidence references rather than being bulk-imported into the map.

The empty “数据接口” entity type is removed. Sources use `access_bindings` to reference real MCP/Skill search, read, and download operations. BPCS is confirmed to use MCP and has a separate placeholder “问题单查询” binding; its actual endpoint, tool, and parameters remain unspecified. The repository source has no direct query binding. Case-Wiki MCP retrieval must not impersonate current BPCS-ticket queries. Future document platforms follow the same pattern.

Reconsider an interface entity only when independent version, ownership, status, or caller-dependency management is needed. Real contracts and host permissions remain mandatory.

Add further RunbookSets when independent workflows such as knowledge quality checks or publishing arise. Adding a knowledge base or changing its retrieval backend alone does not require a new set.

### 3.6 Tool installation information and automatic setup

For “query the current status of a BPCS ticket,” the host selects `system:bpcs` and resolves its ticket-query binding. If the tool is installed and its identity, permissions, and contract match, query directly. Otherwise, first use that Toolkit's complete connection information and dedicated instructions to register MCP. If those details are insufficient, read the workspace setup guide and find verified information on its configured platform. After setup, rediscover the required tool and schema, then resume the original query.

| Layer | Information and location | Responsibility |
|---|---|---|
| MCP service connection | Toolkit `configs.connection`: status, transport, complete endpoint URL or local launch contract, authentication references | Multiple tools share one server configuration; do not duplicate it per method |
| MCP service setup instructions | Toolkit `configs.installation`: status, mode, instructions, documentation URL; local packages also require package URL and fixed version | Remote mode `register_remote`; local mode `install_package` |
| Skill installation instructions | Native `skill_url`; `metadata.installation_status/mode/version/documentation_url/instructions` | Install the complete external package; record compatibility/dependencies in `compatibility`; resource Skill implementation need not be embedded |
| Workspace guide | `workspace-tool-setup` in the same RunbookSet, role `workspace_setup_guide` | Read inline SKILL.md directly; supplies platform, prompt, and common setup rules, and cannot be a resource access target |
| Orchestration and host | `test-knowledge-orchestrator` and host tools | Detect missing capabilities, install/register, rediscover and verify, then resume retrieval |

A remote MCP address must be the complete service endpoint, not only an alias or a documentation page. Connecting to a remote service does not require installing its server software. Local stdio MCP needs a package, dependencies, and launch command/arguments. Share public installation metadata, but keep tokens, passwords, actual headers, and environment values in the host; the map stores authentication references only.

The following non-executable placeholder uses knowledge-map conventions inside the native Toolkit's open `configs` container:

```json
{
  "connection": {
    "status": "placeholder",
    "transport": "streamable_http",
    "url": "https://example.invalid/mcp/bpcs-tickets",
    "authentication": { "method": "host_managed", "credential_ref": "example-bpcs-credential" }
  },
  "installation": {
    "status": "placeholder",
    "mode": "register_remote",
    "documentation_url": "https://example.invalid/tool-platform/mcp/bpcs-tickets",
    "instructions": "按真实接入文档注册完整端点，解析宿主认证引用，连接后重新发现问题单查询工具与参数。"
  }
}
```

`workspace-tool-setup.metadata` centrally stores `platform_name`, `platform_url`, `platform_status`, and `installation_prompt`. These currently contain xx平台, a placeholder URL, and a placeholder prompt. Prefer dedicated tool information, falling back to the platform only when needed. An unconfigured platform does not disable an installed capability or complete dedicated setup instructions. If neither source is sufficient, return blocked without inventing package names, commands, or addresses.

Plan-only mode does not install, register, authenticate, or visit the installation platform. During execution, the host automatically performs setup within the task's authorization and host permissions; existing authorization need not be requested again, and instructions cannot grant new permissions. Preserve existing configuration and same-name connections pointing elsewhere. Report specific blockers when login, installation permission, or session reload is unavailable. The main Agent manages shared setup to avoid duplicate worker installations.

Separate resource configuration `ready|blocked`, dedicated installation information `installation.status`, and actual host capability `available|missing|blocked`. Missing installation details do not disable an installed tool. Rediscover, load, and verify identity and current schemas after installation; successful file copying or configuration writes prove neither callability nor retrieval success. Limit each missing target to one lookup, one setup action, and one rediscovery, with at most one transient retry, all within the plan's budget.

The deterministic script validates and returns connection metadata, installation information, and guidance; UModel does not run installation steps. A capable host Agent follows the [tool setup reference](../../../skills/test-knowledge-orchestrator/references/tool-setup.md). No cross-host automatic installer service is implemented.

## 4. Resource routing

| Resource | Select for | Execution entry | Required evidence |
|---|---|---|---|
| 非问题案例库 | Similar cases and historical experience | Actual declared MCP tools | Case/page reference, passage, applicability; not proof of current BPCS state |
| 测试设计领域知识图谱 | Test objects, relationships, and constraints | Actual graph query/retrieval MCP tools | Node/edge or item references, relationship semantics, scope and version |
| 用例代码仓知识 | Test flow, structure, implementation meaning | Resolve/acquire repository and read `codedoc/` | Repository identity, actual commit, relative path, lines or section |
| NV / AT / MML 知识库 | Commands, parameters, values, manual constraints | Host Skill loaded by its actual name | Manual, version, section/page or source fragment |

A business system is registered as a knowledge source. Current ticket facts require resolvable operations on that source, a real access contract, and host permission; no separate “数据接口” entity is required. BPCS has a separate placeholder MCP binding. Do not infer endpoints from its name or substitute historical cases for current ticket records.

Apply hard product, version, language, and access constraints before ranking relevance and availability. Report an unavailable preferred source as a gap; a fallback must not impersonate that source.

### 4.1 How intent selects resources

Descriptions are the main evidence, together with `content_summary`, knowledge categories, topic relations, source roles, and registered product/version/time/coverage boundaries. The host Agent currently makes this semantic judgment; no separate intent classifier or vector routing index is implemented. Resource selection and tool setup are separate: `access_bindings` determines how to access a resource, not its relevance. Missing tools must not turn historical cases into current business facts.

“Experience with similar symptoms” maps to case Wiki; “the current status of a BPCS ticket” maps to the business source; “a test case's initialization flow” maps to codedoc; “constraints on an AT parameter” maps to manuals. Plans retain the matching description/topic and selection rationale. Broad descriptions or unknown scope require bounded clarification/discovery, without fabricated scores or querying every resource.

### 4.2 Placeholder access names

Maintain fictional values in [catalog.json](../../../examples/knowledge-map/catalog.json) and generate [access-bindings.example.json](../../../skills/test-knowledge-orchestrator/references/access-bindings.example.json) for review. The generated file is not a native import payload or active host configuration and should not be edited manually.

| Resource | Placeholder values |
|---|---|
| 非问题案例库 | MCP server: `example-non-problem-wiki`; tool: `example-search-non-problem-cases` |
| 测试设计领域知识图谱 | MCP server: `example-test-design-graph`; tool: `example-query-test-design-graph` |
| BPCS问题确认单系统 | MCP server: `example-bpcs-tickets`; tool: `example-query-bpcs-tickets`; complete endpoint in Toolkit `configs.connection` |
| NV / AT / MML 知识库 | Skill: `example-search-nv-at-mml-manuals` |
| 用例代码仓 | URL: `https://example.invalid/testcase-repository.git`; knowledge path: `codedoc/` |

The file also provides collection placeholders. The `collection_id` / `graph_id` parameter names must be checked against actual tool schemas; they do not establish a backend contract. The four knowledge-base bindings and BPCS binding have `binding_status=placeholder` and `executable=false`; capability, connection, and installation details remain unverified. The shared setup instructions are readable, but their platform is a placeholder. Repository files have no separate Skill declaration. After verifying entries, parameters, and setup information, update the declarations and bindings, then build, validate, and apply.

Explicitly marked placeholder declarations are imported into the shared set to verify discovery and entry selection. The resolver and retrieval Skill block placeholder calls and repository acquisition; these flags are catalog/host conventions, not a built-in UModel execution-disable switch.

## 5. Retrieval plan and results

Record the question, constraints, selected resources and reasons, operations, dependencies, access resolution, expected evidence, and stopping conditions. Keep the user-visible plan brief.

The following is a **proposed host-internal format**, not a UModel Query API request or universal RAG/MCP input. Code examples intentionally preserve the Chinese business identifiers used by the workspace.

```yaml
schema_version: 1
status: example_not_executed
workspace: knowledge-map
question: 解释某用例初始化流程并核对其 AT 命令约束
constraints:
  testcase: null
  product: null
  version: null
sources:
  - resource_id: kb:testcase-codedoc
    reason: 解释代码行为
  - resource_id: kb:nv-at-mml
    reason: 核对手册约束
steps:
  - id: 定位用例资料
    resource_id: kb:testcase-codedoc
    action: repository_search_and_read
    depends_on: []
    access_resolution: pending
    expected_evidence: 仓库提交版本与文档原文位置
  - id: 核对手册
    resource_id: kb:nv-at-mml
    action: skill_search_and_read
    depends_on: [定位用例资料]
    input_from: 已读用例资料中的命令和适用条件
    access_resolution: pending
    expected_evidence: 手册版本及章节依据
stop_conditions:
  - 已有足够证据回答各子问题
  - 达到宿主调用或时间预算
  - 所需入口或访问条件缺失
```

A `null` value denotes unknown example input. Do not submit it or an invented value as a valid required tool argument. Use context to resolve concrete test cases and constraints; ask only when an unknown materially changes the result.

| Status | Meaning |
|---|---|
| `success` | Read evidence sufficient to support the answer |
| `no_match` | Executed a valid search with no matches |
| `partial` | Some valid evidence, incomplete coverage |
| `blocked` | Missing location, capability, permission, or required input |
| `failed` | Execution attempted but network, service, or parsing failed |

Retain resource ID, source location, source version/time, retrieval time, and the excerpt or structured fact. Repository evidence also records the actual commit. For uncommitted content, add the file content hash and local-modification status; HEAD alone does not identify it.

An untraceable RAG answer is an unverified summary. Present conflicting case, code, and manual evidence with its applicability conditions rather than silently merging it.

### 5.1 Direct execution and subagent delegation after planning

The main Agent owns intent, resource selection, binding resolution, dependencies, budgets, final evidence checks, and the answer. Independent subquestions requiring multiple searches and document reads may be delegated when the host permits it and the worker has the actual tools. Use direct calls or concurrent tool calls for simple requests; do not require one Agent per knowledge base.

Verify access and prerequisite evidence before dispatch. Give each worker a bounded task covering resources, operations, scope, versions, input evidence, budget, and expected evidence. It searches and reads within that scope, returning actual operations, findings, original references, and failures. It does not replan the whole question, spawn further agents, or expand the resource scope. The main Agent checks the evidence before releasing dependent tasks and resolves conflicts and coverage gaps.

For example, graph and case queries can run concurrently when their inputs are independent. Manual checks that need commands extracted from repository documents must wait for that evidence. Without subagent support, execute the same plan directly. Delegation does not activate placeholder entries or automatically grant workers the main Agent's tools or permissions.

See this Skill's [query delegation reference](../../../skills/test-knowledge-orchestrator/references/query-delegation.md). These are execution instructions, not another Skill or a persistent scheduler; multi-agent execution against real sources remains unverified.

## 6. Automatic repository acquisition

### 6.1 Shared and host-local information

| Shared map | Host-local state |
|---|---|
| Stable ID such as `source:testcase-repository` | Optional repository ID to checkout bindings |
| Confirmed canonical URL without credentials | Current workspace and managed cache root |
| Knowledge → “存放于” → repository, with `codedoc/` | Existing Git identity, SSH, and credential configuration |
| Documentation provenance, applicability, synchronization evidence | Acquisition policy, cached commit, last check time |

Local paths are optional optimizations. The initial catalog retains an empty legacy `local_root` field; this draft does not migrate payloads or runtime models and does not depend on that shared field.

### 6.2 Resolution order

1. Check whether the current workspace is the right repository and version.
2. Check explicit host bindings.
3. Check suitable managed-cache versions.
4. If none match, acquire from the confirmed URL under host policy.
5. Verify identity, actual commit, and knowledge path before reading.

“Latest” requires a remote check. If the user requests current uncommitted content, read it without changing the checkout and label its state. An existing path does not override version constraints.

A placeholder URL cannot be cloned. An explicitly trusted local binding can still support a local read; with neither valid URL nor binding, return `blocked`.

### 6.3 Acquisition decisions

| Decision | Default design |
|---|---|
| Repeated download confirmation | Execute directly for a clear target when the installed host policy permits acquisition; follow host permissions for exceptions |
| Destination | Host-specific managed cache |
| Developer checkout | Read-only inspection; no automatic pull, checkout, reset, stash, or clean |
| Version | Explicit user version → confirmed applicability mapping → remote default branch; pin and record the actual commit |
| Provenance fields | Do not automatically treat `source_revision` as a checkout instruction |
| Documentation-first access | Prefer scoped `codedoc/` access where supported; no default recursive submodules or full-repository reverse engineering |
| Unsupported partial acquisition | Full fallback only within explicit host size/time policy; otherwise report the limit |
| Refresh | Refresh managed copies for latest requests or missing versions; reuse fixed commits |
| Mirrors | Only host-configured, permitted mirrors; no automatic forwarding of private repositories to public mirrors |
| Missing `codedoc/` | Report missing documents; narrowly inspect source only when the task needs it |
| Evidence | A completed download does not prove code behavior or documentation synchronization |

Detailed mechanics are in the retrieval Skill's [repository access reference](../../../skills/test-knowledge-orchestrator/references/repository-access.md).

### 6.4 Host configuration example

This is a proposed convention for the Skill, **not a built-in UModel configuration or implemented parser**. Equivalent host settings are acceptable.

```yaml
schema_version: 1
umodel:
  workspace: knowledge-map
  domain: 知识地图
  connection_ref: null
repositories:
  acquire_missing: true
  cache_root: null
  prefer_sparse: true
  allow_full_fallback: false
  refresh_policy: on_latest_or_missing_ref
  local_bindings: {}
```

- Resolve `connection_ref` from the connected UModel MCP, CLI profile, or explicit API configuration.
- A null `cache_root` asks the host to choose its user cache directory and create `knowledge-map/repositories` inside it, recording the absolute location.
- `local_bindings` is optional. A user can bind `source:testcase-repository` to their own path list, or rely entirely on URL acquisition.
- Reuse host Git credentials. Do not store credential values in these settings or write host paths back into the shared map.

## 7. Skill files and reuse

| File | Purpose |
|---|---|
| [SKILL.md](../../../skills/test-knowledge-orchestrator/SKILL.md) | Entry instructions, trigger scope, workflow, evidence requirements |
| [UModel discovery reference](../../../skills/test-knowledge-orchestrator/references/umodel-discovery.md) | Resource/Runbook queries, entity context, host name resolution |
| [Repository access reference](../../../skills/test-knowledge-orchestrator/references/repository-access.md) | Branch within the retrieval Skill: checkout reuse/acquisition, versions, cache, knowledge paths |
| [Query delegation reference](../../../skills/test-knowledge-orchestrator/references/query-delegation.md) | Direct calls versus subagent dispatch, task scope, evidence collection, and dependency checks |
| [Placeholder access example](../../../skills/test-knowledge-orchestrator/references/access-bindings.example.json) | Generated capability/installation declarations, four knowledge-base bindings, and two sources; BPCS has a placeholder MCP binding, the repository source has no direct binding |
| [Tool setup reference](../../../skills/test-knowledge-orchestrator/references/tool-setup.md) | Prefer dedicated setup instructions, use the shared platform as fallback, and verify after automatic setup |
| [Binding resolver](../../../skills/test-knowledge-orchestrator/scripts/resolve-access.cjs) | Set/entry references, configuration states, and resource parameters |
| [Workspace registration package](../../../examples/knowledge-map/README.md) | Authoritative catalog, build, migration, and live read-back commands |

The existing `github-repo-download` Skill informed the identify/acquire/verify sequence, but its environment-specific network and public-mirror assumptions do not apply automatically to enterprise repositories. This draft does not depend on that Skill.

Initially the host can call existing Git and file tools directly from these instructions; no dedicated download service is required. Validate automatic acquisition against real repositories and tools. Extract a deterministic helper later if consistency across hosts requires it.

## 8. Acceptance and current boundaries

| Scenario | Expected behavior |
|---|---|
| Name-only declaration without inline files | Load the actual host-installed Skill |
| Shared MCP tool across two libraries | Preserve separate resource selection parameters |
| Matching local checkout | Read without downloading again |
| No checkout; valid URL and policy | Acquire into managed cache, verify commit and path, then read |
| Dirty developer checkout or wrong version | Preserve it; read the selected committed content or use a separate cache |
| Placeholder URL and no binding | Return blocked without a network request |
| Latest requested but remote unreachable | Do not claim the cached copy is latest; label any partial result |
| Requested historical commit absent from shallow clone | Acquire within budget or report failure, never substitute the default branch |
| Missing codedoc or pointer-only content | Distinguish absent documentation from content not yet acquired |
| Documentation source version differs | Report the mismatch rather than inferring synchronization from location |
| One source unavailable | Continue independent steps and report partial coverage |

The current delivery includes the registration package, a retrieval Skill with repository access and on-demand setup, a deterministic resolver, and tests, supporting exact Skill/setup-guide discovery and idempotent read-back. See the [review guide](../guides/test-knowledge-orchestrator-review.md) for OpenCode installation and trials. No plugin publication, placeholder repository clone, or RAG rebuild ran. External integration still requires a real repository URL, three MCP endpoints and server/tool identities, the manual Skill package/version, dedicated installation instructions and shared platform details, selectors, and host verification.

Acceptance has three layers: Skill structure and local references; discovery queries against a real UModel connection; external retrieval against real repository/MCP/manual access. Passing earlier layers does not prove the last. Maintain the repository draft with both language versions; earlier user-directory artifacts remain historical snapshots.

Implementation references: [Query Service](../guides/query-service.md), [MCP](../reference/mcp.md), [RunbookSet schema](../../../schemas/core/dataset/runbook_set.schema.yaml), and [UModel discovery reference](../../../skills/test-knowledge-orchestrator/references/umodel-discovery.md). The host chooses capabilities, public query contracts return map data, and external execution is verified separately.
