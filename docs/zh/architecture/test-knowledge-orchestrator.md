# 测试知识检索编排设计

English: [Test Knowledge Orchestrator Design](../../en/architecture/test-knowledge-orchestrator.md)

日期：2026-11-28\
适用工作区：`knowledge-map`；域：`知识地图`\
状态：共享访问集合已迁移到本地知识地图工作区；检索编排 Skill 内含代码仓访问和按需工具接入分支，源代码与 OpenCode 安装分别核验，未加入发布插件。外部连接仍为占位，未执行真实仓库下载或外部知识检索。

`knowledge-map` 和下面四类资源来自本次业务工作区设计，不是仓库默认 quickstart 自带的数据；使用前须确认实际环境已登记相应模型与资源。

**可以在 Skill 中规定自动获取代码仓。**宿主根据地图中的仓库身份和地址，优先复用合适的本地副本；没有副本时，在允许获取仓库的宿主策略下下载到自己的缓存，再读取 `codedoc/`。共享地图不要求登记每个人的本地路径。

## 1. 先看一次查询

假设用户问：“解释某用例的初始化流程，并核对其中 AT 命令的手册约束。”真实仓库地址、手册 Skill 与访问条件均已配置时，期望路径为：

1. 识别两个子任务：代码行为解释、手册约束核对。
2. 查询地图，找到“用例代码仓知识”和“NV / AT / MML 知识库”。
3. 沿“存放于”找到“用例代码仓”，取得仓库地址和根目录相对路径 `codedoc/`。
4. 解析本地位置；没有合适副本则自动获取到宿主缓存，确定实际提交版本。
5. 在 `codedoc/` 检索用例并读取命中文档，提取实际出现的 AT 命令与版本条件。
6. 由宿主加载手册检索 Skill，以这些命令和条件检索 RAG，并读取来源依据。
7. 返回代码解释、手册约束、证据引用和差异；缺少依据的结论标明缺口。

第 6 步依赖第 5 步的命中内容。只有互不依赖的检索才并行，不能为了“多库检索”盲目请求全部资源。

当前目录的真实仓库地址和手册 Skill 名称尚未补齐，所以现在只能完成地图发现与计划生成，不能把上述示例当成已执行结果。

## 2. 一个入口 Skill，按能力分流

入口显示名为 **测试知识检索编排**，机器名为 `test-knowledge-orchestrator`，服务测试设计、测试开发和测试执行中的知识查询。域、业务实体和关系继续使用中文；Skill 的机器名沿用宿主命名规范。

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

入口 Skill 应先在宿主可发现，避免出现“必须先运行检索 Skill，才能在地图上找到这个检索 Skill”的循环。资源专用 Skill 仍可通过 RunbookSet 名称声明发现。

首版无需拆成“意图识别 Skill、资源选择 Skill、计划 Skill”等多个步骤技能。代码仓定位、按需获取与文档读取作为 `test-knowledge-orchestrator` 内部的仓库文件分支，详细规则放在其参考文件中，不单独定义、登记或安装代码仓访问 Skill。

## 3. 谁负责什么

| 层次 | 责任 | 本方案的边界 |
|---|---|---|
| UModel 地图 | 查询资源、主题、来源、存放关系和访问声明 | 不自动下载仓库，不代理外部 MCP，不执行 RAG 问答 |
| 知识检索 Skill | 意图分解、资源选择、任务计划、分流、失败处理和证据组织 | 是宿主执行规则；本草案没有另建常驻服务 |
| 宿主 Agent | 加载 Skill，解析工具注册、调用工具，维护本机绑定和任务状态 | 真实工具 schema、凭据和权限以宿主为准 |
| MCP / RAG Skill / API / Git 与文件工具 | 执行具体检索、读取、获取仓库 | 只接收各自契约支持的参数 |

这里的“检索计划”是宿主的任务计划。UModel 原生日志、指标方法产生的存储查询计划与它不同；不能把原生规划能力理解为已包含跨 Wiki、RAG、图谱和代码仓的编排。

现有 [umodel-query](../../../skills/umodel-query/SKILL.md) 可复用其地图查询规则。本草案不修改既有 Skill 的执行语义。

### 3.1 内嵌文件要求来自哪里

[umodel-skill-runner](../../../skills/umodel-skill-runner/SKILL.md) 本身是一份宿主执行指引，不是 UModel 服务内置的通用 Skill 执行引擎。它第 6 步要求返回非空的 `files[].SKILL.md`，失败规则规定缺少内嵌文件时停止。

这意味着：即使宿主已经安装了目标 Skill，若地图只返回名称，这份 runner 指引仍会停止，因为它没有定义“按名称加载宿主实现”的分支。这是现有 runner 与本方案的调用约定不匹配。

当前 [Skill schema](../../../schemas/includes/skill_config.schema.yaml) 必填的是 `name`、`display_name` 和 `description`，没有把 `files` 标为必填；[查询实现](../../../internal/query/executor.go) 的 `relatedSkillsForEntitySet` 也不以存在内嵌文件为返回条件。因此不应将 runner 的限制解释成“UModel 强制保存 Skill 实现”。

本方案由知识检索 Skill 解析宿主名称引用。后续若扩展通用 runner，可显式区分“宿主已安装实现”和“内嵌实现”，明确选择规则；无需为解决这个不匹配先修改 EntitySet 或 RunbookSet 模型。

### 3.2 从三个旧定义迁移到一个共享集合

`runbook_set` 是一个框架模型类别，具名集合是模型定义，集合内 Skill/Toolkit 是配置声明，不是运行时业务实体。

旧版三套访问指引已合并为一个“知识访问指引”RunbookSet。“知识库”和“知识来源”各有一条 RunbookLink 挂接该集合；案例、图谱和手册通过资源绑定选择条目，代码仓知识使用仓库文件绑定。独立本地手册来源已移除，主题为测试设计、测试开发、测试执行；BPCS 与代码仓统一归入知识来源，原始资源标识和 `codedoc/` 存放关系保留。

当前集合有三个 MCP Toolkit，分别用于案例 Wiki、测试图谱和 BPCS 原始问题单；两个 Skill 条目分别为手册检索声明、内嵌“工具查找安装指引”。后者是工作区说明，不是知识检索入口。跨库编排 Skill `test-knowledge-orchestrator` 由宿主直接启动，内含仓库文件处理流程；编排入口和仓库分支均不在集合中另作 Skill 声明。

RunbookLink 仍只筛选整个集合。具体条目选择由绑定解析器和宿主执行；原生 `list_skills` 支持按明确 ID 返回 Skill 详情。能力声明可以复用，集合数量无需与知识库数量相等。

权威登记源是当前仓库的 [catalog.json](../../../examples/knowledge-map/catalog.json)，迁移入口是 [workspace.cjs](../../../examples/knowledge-map/workspace.cjs)。原用户目录中的旧包仅作为历史产物保留，不再作为本工作区的更新入口。

### 3.3 三种分组方案的评估

| 方案 | 优点 | 限制 | 判断 |
|---|---|---|---|
| 按案例、图谱、手册等业务资源分组 | 当前入口对应清楚，方便逐项接入 | 复用规则可能随业务名称重复；当前还没有真实契约证明必须独立 | 可作接入占位，不固化为长期分类 |
| 按 LLM Wiki 检索、图谱访问、RAG 检索分组 | 比业务名称更贴近检索策略，策略确有差异时便于复用 | 内容组织与检索服务模式并列，存在重叠；不能覆盖全部文件访问场景 | 可作可组合的策略标签或指引名称，不作互斥子类型 |
| 全部统一为一个“知识访问能力” | 上层职责和调用意图统一 | 若集合里混放多套专用入口，宿主需额外按资源解析和筛选；名称统一不等于契约统一 | 适合作为上层概念，是否只建一个 RunbookSet 需看实际入口 |

在本方案语境中，LLM Wiki 描述知识整理/组织方式；图谱描述关系化组织及查询能力；RAG 描述检索内容参与答案生成的服务模式。这些维度可以组合。图谱用于 RAG 的公开实例可见 Microsoft GraphRAG：`https://microsoft.github.io/graphrag/`；RAG 流程参考：`https://learn.microsoft.com/en-us/azure/foundry/concepts/retrieval-augmented-generation?view=foundry-classic`。资源仍可通过 MCP、Skill 或文件工具访问，不能由内容标签推出具体接入协议。

**推荐：统一“知识访问”的上层职责，分开维护资源属性、检索指引与实际绑定。**“知识访问能力”在此是设计概念，不新增 UModel kind，也不默认新增访问能力 EntitySet。

- 资源属性回答“有什么知识、以什么方式组织、适用于什么范围”。
- 可复用指引回答“怎样检索、怎样读取依据、怎样处理返回结果”，由 RunbookSet 在有实际管理价值时承载。
- 实际绑定回答“当前资源使用哪个宿主 Skill/MCP 工具或仓库路径，以及需要哪些选择参数”。

例如，案例 Wiki 和手册如果确实复用同一个检索 Skill、相同证据读取流程，仅集合参数不同，可以共用一套指引；若一方返回原文片段、另一方只返回生成答案，且证据核对过程不同，则可能需要不同指引。若某图谱同时支持内容搜索和关系遍历，可以复用搜索指引并增加关系探索指引，不必给整个知识库强制选唯一类别。

单一 RunbookSet 可以承载多项具体 Skill/Toolkit 声明，由资源绑定指向适用条目。当前 RunbookLink 筛选整个集合；未指定 `skill_ids` 时，`list_skills` 会枚举匹配集合中的所有具名 Skill。查询实现支持显式 `skill_ids` 筛选，但不会自动从知识库属性推导这些 ID；宿主需要先解析资源绑定。Toolkit 声明通过 `.umodel` 读取后，再按绑定定位具体工具。

仅在集合中登记通用编排入口、把专用能力全部放在实体字段中的方案可以运行，但减少了 RunbookSet 对实际访问能力的承载。本节将此前这一推荐修正为“多项访问声明 + 独立检索编排”。旧三个定义已完成迁移，集合内容、绑定字段、读取规则和验证已同步更新。

### 3.4 当前实现

**采用一个“知识访问指引”RunbookSet 登记外部 MCP/Skill 能力；`test-knowledge-orchestrator` 作为宿主的检索编排 Skill，同时直接处理仓库文件访问。**案例、图谱和手册绑定引用适用条目，仓库文件绑定只保存仓库引用、相对路径和状态。适用范围是当前四类知识资源，不要求今后所有运维流程也共用这个集合。

| 内容 | 推荐目标 |
|---|---|
| “知识库”EntitySet | 保留现有类型和四个知识库实体 |
| RunbookSet | 一个，名称“知识访问指引”；在 `skills`、`toolkits` 中登记实际访问能力声明 |
| “知识来源” EntitySet | 统一容纳具体业务系统、文档平台和代码仓；以来源类型区分，不重复创建同一对象 |
| RunbookLink | 两个集合级绑定：知识库、知识来源分别挂接同一个“知识访问指引”；不替代逐资源条目选择 |
| 具体访问绑定 | 知识库和知识来源各自维护 `access_bindings`；MCP/Skill 引用集合条目，仓库文件保存方式与位置；来源可为空绑定，不据此虚构能力 |
| 检索编排 | `test-knowledge-orchestrator` 由宿主直接发现，负责资源选择、计划、访问分派和证据归并；本集合不再把它作为资源访问条目 |
| 代码仓知识绑定 | `access_mode=repository_files`，引用独立仓库实体和 `codedoc/` 相对路径；检索编排直接使用宿主 Git/文件工具，不绑定额外 Skill |
| 宿主私有配置 | 本地路径、连接别名解析、缓存目录、凭据和实际可用工具 |
| 工具接入与安装信息 | Toolkit `configs.connection` 保存完整非敏感连接信息，`configs.installation` 保存专用接入步骤；Skill 声明保存包地址、版本与安装说明；凭据仅引用宿主配置 |
| 工作区工具查找安装指引 | 同一 RunbookSet 内的 `workspace-tool-setup`，直接读取正文；提供统一平台及提示词，供专用安装信息不足时查找 |

`access_bindings` 是在“知识库”和“知识来源”EntitySet 声明的 JSON 数组业务字段，不是新增实体类别，也不是 UModel 内置自动路由功能。MCP/Skill 绑定包括操作、RunbookSet 引用、条目定位、必要的工具名称、资源参数和状态。仓库文件绑定使用 `access_mode=repository_files`，不含集合或条目引用，仅记录操作、仓库引用、相对路径和状态。外部能力声明在集合中维护一次；仓库处理规则在检索 Skill 内维护。真实工具参数按宿主 schema 构造，凭据值留在宿主。

| 知识库 | 访问入口 | 知识库特有的绑定内容 |
|---|---|---|
| 非问题案例库 | 案例访问 Toolkit 及检索、读取等 MCP 工具声明 | 集合与适用范围参数 |
| 测试设计领域知识图谱 | 图谱访问 Toolkit 及查询工具声明 | 图谱与查询范围参数 |
| NV / AT / MML 知识库 | 手册检索 Skill 名称、显示名和用途 | 手册集合与版本参数 |
| 用例代码仓知识 | `test-knowledge-orchestrator` 的仓库文件分支，无独立 Skill 声明 | 仓库资料源引用、相对路径和版本要求 |

每个知识库应有明确的访问绑定，但不强制“一库一个 Skill”或“一库一个 Toolkit”。同一能力可供多个知识库复用，一个知识库也可按检索、读取、关系查询等操作绑定多项能力。集合内的条目是配置声明，不是 RunbookSet 下的运行时业务实体；MCP 工具无需为了形式统一而包装成 Skill。LLM Wiki、图谱、RAG 继续作为内容组织或检索服务属性。

执行路径：宿主加载 `test-knowledge-orchestrator` → 查询并选择知识库 → 读取资源绑定 → 按访问方式定位实际入口 → 取得并归并证据。Skill 绑定从关联 RunbookSet 解析原生 Skill ID，再用 `list_skills([skill_id], true)` 缩小返回；MCP 绑定从 `.umodel` 返回的 Toolkit 中定位工具；仓库文件绑定直接核对仓库来源、存放关系和路径，再执行本 Skill 内的参考步骤。绑定为空、占位、悬空或失配时报告该资源不可执行，不把共享集合中其他条目视为可用替代，也不递归调用编排 Skill。

这项设计保留了 UModel 对具体能力的声明与发现，同时将跨库编排留在宿主。代价是仍需实现条目引用校验和宿主按资源选择；RunbookLink 不会自动执行逐条目过滤。若以后要求查询服务仅凭实体上下文自动返回适用条目，应扩展原生条目筛选契约，或按适用范围拆分 RunbookSet，不能声称现有集合级绑定已经实现这一行为。

声明、资源绑定及审阅样例从同一登记源生成。当前有 3 个 EntitySet、3 个 EntitySetLink、1 个 RunbookSet、2 个 RunbookLink，共 9 项模型定义、9 个资源实体、8 条关系。图谱覆盖测试设计；代码仓知识覆盖测试开发；案例覆盖测试执行；NV / AT / MML 覆盖测试开发和测试执行，初始新增归类仍标记 proposed。宿主安装单独核验；真实 MCP、手册 Skill 与仓库访问仍未接通。

### 3.5 知识来源与访问操作

“知识来源”表示来源角色，“业务系统”“文档平台”“代码仓”是其来源类型。BPCS 的 `resource_id=system:bpcs` 与代码仓的 `resource_id=source:testcase-repository` 保持不变，不为同一对象复制两个节点。原生实体地址随类型变更迁移，关联边同步改指。

“来源于”表示知识依据，“存放于”表示知识内容位置；代码仓可同时承担两种角色。具体问题单、文档章节和源码文件仍作为检索证据引用，不因为统一来源而全量导入地图。

移除空的“数据接口”实体类型。查询、读取、下载操作由来源的 `access_bindings` 引用真实 MCP/Skill 声明。BPCS 已确认使用 MCP，登记独立“问题单查询”占位绑定，实际端点、工具和参数仍待补充；仓库来源没有直接查询绑定。非问题案例库的 Wiki MCP 不能当成 BPCS 当前问题单查询接口。文档平台未来按同样方式登记。

只有需要独立管理接口版本、负责人、状态或调用依赖时，才重新考虑接口实体；真实契约和宿主权限始终必需。

以后出现独立的知识质量核验、更新发布等流程时，再按其流程和适用范围增加 RunbookSet；新增知识库或换一种检索后端本身不触发增加集合。

### 3.6 工具安装信息与自动接入

以“查询 BPCS 单当前状态”为例：宿主先选 `system:bpcs`，解析其问题单查询绑定。工具已安装且身份、权限与契约匹配时直接查询；缺少工具时，优先按该 Toolkit 的完整连接信息和专用说明注册 MCP。专用资料不足时，读取工作区的工具查找安装指引，到配置的统一平台查找并核验。接入后重新发现所需 tool 和 schema，继续原来的查询任务。

| 层次 | 内容与存放位置 | 责任 |
|---|---|---|
| 单个 MCP 服务的连接 | Toolkit `configs.connection`：状态、传输方式、完整端点 URL 或本地启动配置、认证引用 | 多个 tool 共用一个服务配置，不按方法重复登记 |
| 单个 MCP 服务的接入说明 | Toolkit `configs.installation`：状态、模式、说明、文档地址；本地包另含包地址和固定版本 | 远程 `register_remote`；本地 `install_package` |
| 单个 Skill 的安装说明 | 原生 `skill_url`；`metadata.installation_status/mode/version/documentation_url/instructions` | 安装完整外部包，适用性和依赖可记录在 `compatibility`；无需内嵌资源 Skill 实现 |
| 工作区通用指引 | 同一 RunbookSet 的 `workspace-tool-setup`，角色 `workspace_setup_guide` | 直接读取内嵌 SKILL.md，提供平台入口、提示词和通用接入规则；不是资源访问绑定目标 |
| 编排与宿主 | `test-knowledge-orchestrator` 和宿主工具 | 判断是否缺能力、按说明安装或注册、重新发现验证、恢复检索计划 |

远程 MCP 的地址必须是完整的服务端点，不能只登记别名，也不能把说明网页当端点。远程连接不要求安装服务端程序；本地 stdio MCP 才需要安装包、依赖、启动命令与参数。MCP 的公开安装信息可以共享，Token、密码、实际请求头和环境变量值留在宿主；地图只保存认证引用。

下面为不可执行的连接与安装占位结构，字段是本知识地图的消费约定，原生 Toolkit 仅提供 `configs` 容器：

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

`workspace-tool-setup.metadata` 集中维护 `platform_name`、`platform_url`、`platform_status` 和 `installation_prompt`。当前为 xx平台、占位地址和占位提示词。先看工具专用信息，缺失才查平台；平台未配置不影响已安装能力，也不影响具有完整专用说明的接入。两处都不足则 blocked，不猜包名、安装命令或真实地址。

只看计划时不安装、注册、认证或访问安装平台。实际执行时，宿主在当前任务授权与权限范围内自动接入；已有授权不重复确认，指引不授予新权限。保留已有配置，不覆盖指向不同端点的同名连接。需要用户登录、缺安装权限、会话不能重新加载时，明确报告具体阻塞项。共享能力由主 Agent 接入，避免多个 worker 重复安装。

区分三种状态：资源配置 `ready|blocked`；专用安装资料 `installation.status`；宿主实际能力 `available|missing|blocked`。工具已安装时不因缺安装资料而禁用。安装成功后必须重新发现、加载、核对身份和即时 schema；复制文件或写配置成功不能证明可调用，更不能证明检索成功。每个缺失目标最多一次查找、一次接入和一次重新发现，临时失败最多一次重试，均计入计划预算。

确定性脚本仅验证和返回连接、安装资料与指引；UModel 不会自动运行安装步骤。具体动作由有相应能力的宿主 Agent 按 [工具接入参考](../../../skills/test-knowledge-orchestrator/references/tool-setup.md) 执行。当前没有跨宿主自动安装服务。

## 4. 四类资源的路由

| 资源 | 何时优先选择 | 执行入口 | 必须保留的依据 |
|---|---|---|---|
| 非问题案例库 | 查相似案例、历史判断和处理经验 | 地图声明匹配到的真实 MCP 工具 | 案例/页面标识、原文位置、适用条件；不能据此声称 BPCS 当前状态 |
| 测试设计领域知识图谱 | 查测试对象、关系、约束与设计关联 | 真实 MCP 图查询或检索工具 | 节点/边或知识条目标识、关系类型、查询范围和版本 |
| 用例代码仓知识 | 查用例流程、代码结构、实现含义 | 仓库定位与获取后读取 `codedoc/` | 仓库身份、实际 commit、相对文件路径、行号或章节 |
| NV / AT / MML 知识库 | 查命令、参数、取值和手册约束 | 宿主按名称加载的真实检索 Skill | 手册名、版本、章节/页码或片段引用 |

业务系统作为知识来源登记。查询当前问题单等业务事实，需要来源上可解析的操作绑定、真实访问契约和宿主权限，不要求独立“数据接口”实体。BPCS 使用独立 MCP 占位绑定，不能从名称猜测接口，也不能用历史案例代替当前问题单记录。

资源选择先满足明确的产品、版本、语言和权限范围，再考虑主题相关性与可用性。不可用的首选资源要报告缺口；替代资源只能补充回答，不能冒充首选资源的结果。

### 4.1 意图如何命中资源

内容描述是主要依据，还要结合 `content_summary`、知识类别、“覆盖主题”关系、来源角色，以及已登记的产品、版本、时间与覆盖边界。当前由宿主 Agent 根据这些元数据做语义判断，没有另建意图分类器或向量路由索引。资源选择与工具接入分开：`access_bindings` 决定怎么访问，不能证明资源与问题相关；工具缺失也不应让历史案例冒充当前业务事实。

例如，“类似现象的处理经验”匹配非问题案例库；“某 BPCS 单现在什么状态”匹配业务来源；“某用例初始化流程”匹配 codedoc；“某 AT 参数的约束”匹配手册库。计划要保留命中的具体描述/主题及选择理由。描述过泛或范围未知时，标记待核实并有限澄清/发现，不捏造匹配分数或盲查全部资源。

### 4.2 接入名称占位

虚构名称在 [catalog.json](../../../examples/knowledge-map/catalog.json) 统一维护，再生成 [access-bindings.example.json](../../../skills/test-knowledge-orchestrator/references/access-bindings.example.json) 用于审阅。后者不是原生导入载荷或已生效的宿主连接配置，不应手工修改。

| 资源 | 占位值 |
|---|---|
| 非问题案例库 | MCP server：`example-non-problem-wiki`；tool：`example-search-non-problem-cases` |
| 测试设计领域知识图谱 | MCP server：`example-test-design-graph`；tool：`example-query-test-design-graph` |
| BPCS问题确认单系统 | MCP server：`example-bpcs-tickets`；tool：`example-query-bpcs-tickets`；完整端点见 Toolkit `configs.connection` |
| NV / AT / MML 知识库 | Skill：`example-search-nv-at-mml-manuals` |
| 用例代码仓 | URL：`https://example.invalid/testcase-repository.git`；知识目录：`codedoc/` |

文件还提供集合标识占位。`collection_id` / `graph_id` 的参数名也需按真实工具 schema 核对，不能据此假定后端契约。四个知识库及 BPCS 的访问绑定均为 `binding_status=placeholder`、`executable=false`；对应资源能力、MCP 接入与工具安装资料尚未核验。统一安装指引正文可读，但平台仍占位。代码仓没有独立 Skill 声明。真实入口、参数与接入信息核验后，在登记源中更新相应声明和绑定，再 build、validate、apply。

占位名称已作为明确标记的声明导入共享集合，便于验证发现和条目定位。绑定解析器与检索 Skill 阻止占位调用及占位仓库获取；占位状态是目录与宿主消费规则，不是 UModel 自带的执行禁用开关。

## 5. 检索计划与执行结果

计划至少记录：用户问题、约束、选中的资源及理由、操作、依赖、入口解析状态、期望证据和停止条件。保留精简计划用于多步任务审阅，不强制把完整内部计划打印给用户。

下面是**拟定的宿主内部格式**，不是 UModel Query API 请求，也不是任何 RAG/MCP 的通用入参：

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

`null` 表示示例中未知，不得把它或臆造值当作工具的有效必填输入。真实请求有具体用例后按现有上下文补齐；仅在未知条件会实质改变结果时追问。

执行状态分开记录：

| 状态 | 含义 |
|---|---|
| `success` | 已读取可支持回答的证据 |
| `no_match` | 确实执行了有效检索但没有命中 |
| `partial` | 有部分有效证据，但覆盖不完整 |
| `blocked` | 缺少地址、能力、权限或必需参数，无法执行 |
| `failed` | 已尝试执行，但网络、服务或解析失败 |

每条证据包含资源 ID、来源定位、来源版本/时间、读取时间、摘录或结构化事实。代码仓另记实际 commit；读取了未提交内容时增加内容哈希和“本地修改”标识，不能仅引用 HEAD 冒充提交内容。

RAG 回答本身若没有可追溯来源，只能作为待核对摘要。案例、代码、手册发生冲突时并列说明证据与适用范围，不能静默合并成确定结论。

### 5.1 计划后的直接执行与子 Agent 委派

主 Agent 负责意图、资源选择、绑定解析、依赖与预算，以及最终证据核验和回答。对于需要多轮搜索与阅读的独立子问题，可在宿主允许且实际工具可用时委派检索子 Agent。单次读取或多个简单请求由主 Agent 直接调用或并发调用，不强制一库一个 Agent。

执行前先确认入口可用及前置证据齐备。子 Agent 接收限定资源、操作、范围、版本、输入依据、预算及证据要求的任务包；在范围内检索和补读，返回实际操作、发现、原始引用及失败原因。它不重新规划完整问题、不继续派生子 Agent，也不扩大资源范围。主 Agent 核验返回证据后才启动依赖步骤，统一处理冲突与覆盖缺口。

例如，图谱关系查询和案例检索在条件独立时可以并行；手册核对若依赖代码仓文档提取的命令，就必须等待该证据。宿主不支持子 Agent 时按同一计划直接执行。委派不能使当前占位入口变为可用，也不会自动继承主 Agent 的工具权限。

详见同一 Skill 的 [查询委派参考](../../../skills/test-knowledge-orchestrator/references/query-delegation.md)。这是执行指引，不新增 Skill 或常驻调度服务；尚未用真实来源验证多 Agent 执行。

## 6. 自动获取代码仓

### 6.1 共享信息与本机信息

| 共享地图 | 宿主本机 |
|---|---|
| `source:testcase-repository` 等稳定仓库 ID | 可选的仓库 ID → 本地副本绑定 |
| 已确认、无凭据的规范仓库 URL | 当前工作区与受管缓存目录 |
| 知识库 → 存放于 → 仓库，路径 `codedoc/` | 已有 Git 身份、SSH/凭据管理器配置 |
| 文档来源版本、适用范围和同步证据 | 获取策略、缓存实际 commit、最近检查时间 |

本地路径是可选优化，不是每位用户必填的共享登记项。当前目录保留空的 `local_root` 兼容字段，本轮不改动登记载荷或运行模型；新消费规则不依赖这个共享字段。

### 6.2 获取顺序

1. 检查当前工作区是否就是该仓库，且符合本次版本要求。
2. 检查宿主的显式本地绑定。
3. 检查受管缓存中的合适版本。
4. 都不满足时，按允许的自动获取策略从已确认地址获取到宿主缓存。
5. 确认仓库身份、实际 commit 和知识路径，再开始读取。

“最新版本”请求需要核对远端目标分支；仅有本地副本不代表最新。用户指定本地未提交内容时，可直接只读该副本并标明状态。其他情况下不要因本地副本恰好存在就放弃版本约束。

只有占位 URL 时不能自动下载。有显式可信本地绑定时仍可只读该副本；既没有有效地址，也没有绑定时，该资源返回 `blocked`。

### 6.3 获取规则

| 决策 | 默认设计 |
|---|---|
| 是否每次询问下载 | 安装后宿主已允许自动获取，且目标明确时直接执行；按宿主权限处理例外 |
| 下载到哪里 | 当前宿主的专用缓存；不要求大家用同一路径 |
| 复用开发目录 | 只读核验和读取；不自动 pull、checkout、reset、stash 或 clean |
| 版本选择 | 用户明确版本 → 已确认适用版本映射 → 远端默认分支；读取时固定并记录 commit |
| 来源版本字段 | `source_revision` 是溯源证据，不能不经判断就当默认 checkout 指令 |
| 文档优先 | 能力允许时按需获取 `codedoc/`，不默认递归子模块或全库逆向 |
| 不支持部分获取 | 仅在宿主允许的大小/时间预算内退回完整获取，否则报告限制 |
| 刷新 | 用户要求最新或所需版本缺失时刷新受管副本；固定提交可复用 |
| 镜像 | 只使用宿主明确配置并允许的镜像；不把企业私仓自动转交公共镜像 |
| 缺少 `codedoc/` | 报告该版本没有知识文档；仅对任务所需代码做限定读取，完整逆向另立任务 |
| 来源可信度 | 下载完成不等于代码行为已验证，也不等于文档与代码同步 |

完整步骤、版本定位和失败规则见检索 Skill 内的 [仓库访问参考](../../../skills/test-knowledge-orchestrator/references/repository-access.md)。

### 6.4 宿主配置示意

下面的配置由拟定 Skill 消费，**不是 UModel 配置，也不是已存在的配置解析器**。宿主可提供等价的设置方式；无需为设计示例立即建立新的配置系统。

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

- `connection_ref` 由已连接的 UModel MCP、CLI profile 或明确的 API 配置提供；未解析不能假装地图查询成功。
- `cache_root: null` 表示宿主选择当前用户缓存目录，在其中创建 `knowledge-map/repositories` 子目录；选定后记录绝对位置。
- `local_bindings` 可选，例如为 `source:testcase-repository` 配一个宿主自己的路径列表；完全不填也能按 URL 自动获取。
- 具体 Git 凭据沿用宿主配置；这些设置不存凭据值，也不回写到共享地图。

## 7. Skill 文件与复用边界

| 文件 | 用途 |
|---|---|
| [SKILL.md](../../../skills/test-knowledge-orchestrator/SKILL.md) | 简洁入口、触发范围、总体流程与证据要求 |
| [UModel 发现参考](../../../skills/test-knowledge-orchestrator/references/umodel-discovery.md) | 查询资源和 Runbook 声明、实体上下文过滤、宿主按名解析 |
| [仓库访问参考](../../../skills/test-knowledge-orchestrator/references/repository-access.md) | 同一检索 Skill 内的仓库分支：复用/获取仓库、版本与缓存、codedoc 定位 |
| [查询委派参考](../../../skills/test-knowledge-orchestrator/references/query-delegation.md) | 直接调用与子 Agent 分派条件、任务边界、证据回收及依赖验收 |
| [接入占位样例](../../../skills/test-knowledge-orchestrator/references/access-bindings.example.json) | 从目录生成的能力及安装声明、四项知识库绑定与两个来源；BPCS 含 MCP 占位，仓库来源无直接绑定 |
| [工具接入参考](../../../skills/test-knowledge-orchestrator/references/tool-setup.md) | 优先工具专用安装说明，统一平台补充查找，自动接入后重新验证 |
| [绑定解析器](../../../skills/test-knowledge-orchestrator/scripts/resolve-access.cjs) | 校验集合及条目引用、配置状态与资源参数 |
| [工作区登记包](../../../examples/knowledge-map/README.zh-CN.md) | 权威目录、构建、迁移与在线回读命令 |

现有 `github-repo-download` 的“确认目标—获取—核验”思路可参考，但其中特定环境的镜像和网络假设不能直接套用到企业仓库。本草案不依赖该 Skill 的存在，不会自动采用它的公共镜像策略。

第一阶段由宿主依据 Skill 调用已有 Git 与文件工具，无需先开发专用下载服务。真实仓库与工具联调后，才能验证自动获取是否可用；若需要多宿主一致行为，再抽取确定性仓库定位/获取辅助程序。

## 8. 验收场景与当前边界

| 场景 | 预期行为 |
|---|---|
| 地图只返回真实 Skill 名称，没有内嵌文件 | 宿主加载已安装实现；不要求 UModel 保存源码 |
| 两个知识库共用 MCP 工具 | 分别保持资源选择参数，不跨库扩大查询 |
| 已有身份/版本匹配的本地仓库 | 直接读取，不重复下载 |
| 没有副本，URL 有效且策略允许 | 获取到受管缓存，核验 commit 和路径后读取 |
| 开发目录有未提交改动或版本不匹配 | 不改动开发目录；按任务选择提交内容或独立缓存 |
| 仓库 URL 占位且没有本地绑定 | 返回 blocked，列出缺失信息，不发送网络请求 |
| 用户要求最新但远端无法访问 | 不宣称本地缓存最新；必要时提供有时间/版本标识的部分结果 |
| 指定旧提交不在浅克隆中 | 在预算内获取所需版本；失败则明确说明，不替换成默认分支 |
| `codedoc/` 不存在或只有指针文件 | 区分缺文档与尚未获取内容，不伪造命中 |
| 文档记录的源版本与所选代码版本不一致 | 说明不一致，不能仅凭路径存在声称同步 |
| 某个库不可用、另一个可用 | 继续独立步骤，报告 partial 与覆盖缺口 |

当前交付包含登记包、内含仓库访问与按需工具接入流程的检索 Skill、确定性解析器与测试，支持精确 Skill/安装指引发现和幂等回读。OpenCode 的安装和试用见[检视指南](../guides/test-knowledge-orchestrator-review.md)；未发布插件、下载占位仓库或重建 RAG。外部接入仍需真实仓库 URL、三个 MCP 的端点与 server/tool、手册 Skill 包及版本、工具安装说明和统一平台、资源参数及宿主能力核验。

验收分为三层：Skill 结构与本地引用检查；使用真实 UModel 连接验证目录查询；使用真实仓库、MCP 与手册 Skill 验证外部检索。前两层通过不代表第三层已连通。仓库内草案应与中英文设计文档一起维护，用户目录中的早期产物仅保留为历史快照。

实现依据：[Query Service](../guides/query-service.md)、[MCP](../reference/mcp.md)、[RunbookSet schema](../../../schemas/core/dataset/runbook_set.schema.yaml)、[UModel 发现参考](../../../skills/test-knowledge-orchestrator/references/umodel-discovery.md)。宿主负责选择能力，公共查询契约负责返回目录数据；外部执行状态需分别核验。
