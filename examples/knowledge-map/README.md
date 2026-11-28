# Knowledge-map workspace

中文：[知识地图工作区](README.zh-CN.md)

Workspace `knowledge-map`, domain “知识地图”. The catalog registers knowledge resources, sources, and access declarations; the host Agent executes retrieval. Wiki, RAG, and graph contents remain external.

## Current structure

- Three EntitySets: 知识库, 知识来源, 知识主题. Business systems, original sources, and data interfaces are no longer separate types.
- Three EntitySetLinks, 9 resource entities, and 8 resource relations.
- One “知识访问指引” RunbookSet with three MCP Toolkits (case Wiki, test graph, BPCS) and two Skill entries (manual-retrieval declaration, tool discovery/setup guide).
- Two RunbookLinks: knowledge bases and knowledge sources each attach to the same “知识访问指引” set.
- Each of four knowledge bases owns `access_bindings`: MCP/Skill bindings reference set entries, while repository-file bindings identify the access mode, repository, and path. Both retain operations and status.
- `test-knowledge-orchestrator` orchestrates in the host and handles repository files directly with Git/file tools; there is no separate repository-access Skill.

| Knowledge base | Access entry | Current status |
|---|---|---|
| 非问题案例库 | Case MCP Toolkit / search tool | Fictional placeholder, execution blocked |
| 测试设计领域知识图谱 | Graph MCP Toolkit / query tool | Fictional placeholder, execution blocked |
| NV / AT / MML 知识库 | Manual-retrieval Skill | Fictional placeholder, execution blocked |
| 用例代码仓知识 | Repository-file branch within `test-knowledge-orchestrator` | URL is a placeholder; real acquisition and reading are unverified |

Knowledge topics are “测试设计”, “测试开发”, and “测试执行”. A knowledge base may cover multiple topics. Initial associations based on purpose are listed below; newly classified relations are marked proposed:

| Knowledge topic | Covering knowledge bases |
|---|---|
| 测试设计 | 测试设计领域知识图谱 |
| 测试开发 | 用例代码仓知识, NV / AT / MML 知识库 |
| 测试执行 | 非问题案例库, NV / AT / MML 知识库 |

The separate “本地手册（PDF / Word / CHM）” source node and its provenance edge are removed; the NV / AT / MML knowledge base remains.

## Knowledge sources and access capabilities

| Knowledge source | Source kind | Stable resource identity |
|---|---|---|
| BPCS问题确认单系统 | 业务系统 | `system:bpcs` |
| 用例代码仓 | 代码仓 | `source:testcase-repository` |

A specific document platform can also be a knowledge source; no instance is registered yet. “来源于” denotes provenance, while “存放于” denotes content location. The repository plays both roles, and the `codedoc/` path remains unchanged.

A source uses its own `access_bindings` to reference actual MCP/Skill search, read, or download capabilities, without a separate data-interface entity. BPCS has a placeholder MCP ticket-query binding; the repository source has no direct query binding. Case-Wiki retrieval must not impersonate original BPCS-record queries. Discoverability of the shared RunbookSet does not make every entry applicable to a source.

## Tool connection and installation

- MCP Toolkit `configs.connection` stores the complete endpoint URL, transport, and authentication reference; `configs.installation` stores dedicated setup instructions and documentation URL. Local stdio additionally requires a trusted package URL, fixed version, and launch command. Tools on the same service share this configuration.
- Resource Skills can use native `skill_url` and `metadata.installation_*` to declare package URL, fixed version, and dedicated instructions; the host installs and loads their implementations.
- `workspace-tool-setup` in the same RunbookSet displays as “工具查找安装指引” and is read directly without installation. Its metadata centrally stores the xx平台 placeholder, platform URL/status, and installation prompt. It cannot be a knowledge-retrieval target.
- Reuse available tools first. When missing, prefer dedicated tool instructions and consult the configured platform only if needed. Within task authorization and host permissions, install/register, rediscover and verify, then resume querying. Do not execute placeholders or install in plan-only mode; configuration writes do not prove successful invocation.

Select knowledge bases by content descriptions, topics, and applicability, not whether a tool is installed; retain matching evidence in the plan. See [design sections 3.6 and 4.1](../../docs/en/architecture/test-knowledge-orchestrator.md) and the [tool setup reference](../../skills/test-knowledge-orchestrator/references/tool-setup.md).

## Files and authority

| File | Purpose |
|---|---|
| [catalog.json](catalog.json) | Authoritative resources, capability declarations, bindings, and relations; replace placeholders here |
| [catalog.cjs](catalog.cjs) | Native model generation, stable resource identity, and reference checks |
| [model.json](model.json) | Generated native UModel payload; do not edit manually |
| [workspace.cjs](workspace.cjs) | Build, validate, migrate, and read back using public REST and Query Service only |
| [queries.json](queries.json) | Resource, access declaration, exact Skill, and repository-relation queries |
| [migration/previous-models.json](migration/previous-models.json) | Pre-migration baseline identifying legacy definitions and preventing unknown overwrites |
| [migration/retired-graph.json](migration/retired-graph.json) | Explicitly retired source/topic records and relation snapshots; never infers deletion of other objects |
| [migration/source-unification.json](migration/source-unification.json) | Legacy source types/identities and retired definitions; retains logical resource IDs while migrating native addresses after checks |
| [access.test.cjs](access.test.cjs) | Entry selection, placeholder blocking, resource isolation, and migration protection |

Earlier files in the user visualization directory remain historical artifacts. Update this workspace from the current repository; do not rerun the old importer.

## Build and use

Run from the repository root with Node.js and an existing UModel service. The default API is `http://localhost:8080`; override it with `UMODEL_ADDR`.

```powershell
node examples/knowledge-map/workspace.cjs build
node examples/knowledge-map/workspace.cjs validate
node --test examples/knowledge-map/access.test.cjs
node examples/knowledge-map/workspace.cjs apply
node examples/knowledge-map/workspace.cjs verify
```

`build` generates `model.json` and the Skill review example; `validate` only validates native models. `apply` checks ownership and model baselines, writes differences, reads back target models/resources/relations, then retires only explicitly listed records. Source/topic deletion is limited to the retirement manifest, removing reviewed edges first. Changed records or unreviewed attached relations stop the operation; other existing relations are not rewritten. Repeated apply produces no writes.

Source unification retains `resource_id`, migrates native `__entity_id__` with the entity type, and redirects three provenance/storage edges. Additional business properties and first-observed times are copied; Query Service's computed `src` / `dest` / `relation` fields are not. Unregistered legacy entities, API instances, external model references, or additional edges stop the migration for review instead of being deleted with the old types.

Snapshots, verification results, and the last successful deployment manifest are written to `.run/knowledge-map/`; `last-applied.json` supports subsequent real-configuration updates. After failure, inspect `last-error.json` and current state before retrying. The current service uses memory storage; reapply after a restart. This package reconstructs the catalog, not external knowledge contents.

## Connect real capabilities

1. Replace MCP server/tool names, complete endpoint/transport, authentication reference, and dedicated setup instructions in the catalog RunbookSet. For manual Skills, supply actual name, package URL, fixed version, installation steps, and verified contract. Repository files require no separate Skill declaration.
2. Update MCP/Skill `access_bindings.entry_ref` and selectors. Keep `access_mode=repository_files` for the repository binding, check its repository reference and relative path, and configure the source's actual URL and address status; retain local paths in host configuration.
3. Replace `platform_name/platform_url/installation_prompt` in the shared guide metadata, and set `platform_status=configured` after verification. Existing capabilities or complete dedicated installation information do not depend on platform readiness; otherwise, a missing platform blocks setup.
4. Verify and separately set connection, installation-information, declaration, and resource-binding states. Declaration metadata/properties use string `"true"` for `executable`; bindings use boolean `true`. Installation-information readiness is separate from tool usability. Repository files check their own binding, source, and host tools.
5. Run build, validate, tests, and apply, then verify actual host setup and read-only retrieval. Resolver `ready` does not prove host installation or permission.

Placeholder tools remain visible through native discovery for review. `binding_status` and `executable` are catalog/host conventions, not UModel execution controls. The orchestrator and resolver must enforce them. Do not invoke fictional names, fetch `example.invalid`, or submit placeholder selectors to a backend.

RunbookLink attaches an entire set. Query exact Skills with `list_skills([id], true)`; read Toolkits through `.umodel` and select the bound MCP tool. Repository files resolve the source and path directly without looking up a set Skill. Visibility of every entry does not make every entry applicable to a resource.

## Verification boundary

The current catalog contains 9 model definitions, 9 resource entities, and 8 relations. Native model validation and exact Skill-ID read-back passed. Current schemas still mark `skills` and `toolkits` experimental. OpenCode installation is verified separately; the published plugin was not changed, and real MCP/RAG access and repository acquisition were not exercised.

Design: [Retrieval and access separation](../../docs/en/architecture/test-knowledge-orchestrator.md). Implementation: [Orchestration Skill](../../skills/test-knowledge-orchestrator/SKILL.md) and [its repository access reference](../../skills/test-knowledge-orchestrator/references/repository-access.md).
