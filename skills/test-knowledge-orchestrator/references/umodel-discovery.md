# UModel 资源与访问声明发现

读取工作区中的资源、集合级挂接与具体条目引用。当前目录为 `knowledge-map` / `知识地图`；使用时重新查询，不把占位样例当成在线配置。

## 1. 选择资源

使用宿主已连接的 UModel MCP 查询工具 `query_spl_execute`、已配置的 `umctl` 或公共 Query REST。所有模型、实体和关系读取均走 Query Service。

```json
{
  "workspace": "knowledge-map",
  "query": ".entity with(domain='知识地图', name='知识库') | project resource_id,display_name,content_summary,access_mode,access_bindings,verification_status | limit 20"
}
```

按 `description`、`content_summary`、知识类别与主题关系判断内容相关性；按已登记的产品、版本、时间和覆盖边界核对范围，再区分知识库与原始业务来源。计划保留命中的具体描述/主题与选择理由。当前由宿主 Agent 做语义判断，没有独立分类模型或向量路由索引；访问协议、工具是否安装不证明内容相关。上述投影是精简发现，遇到缺失字段要进一步读取选中记录，不能将未返回/未登记的范围当成满足。规模增大后使用支持的过滤和分页，不把有限结果当成完整目录。

## 2. 读取集合与挂接

```json
{
  "workspace": "knowledge-map",
  "query": ".umodel with(domain='知识地图', kind='runbook_set') | project domain,name,kind,version,spec | limit 20"
}
```

同样查询 `kind='runbook_link'`，核对其源 EntitySet、目标集合与适用条件。“知识库”和“知识来源”分别挂接同一个“知识访问指引”集合。`toolkits` 保存 MCP 访问和安装信息；`skills` 保存资源 Skill 声明以及角色为 `workspace_setup_guide` 的统一指引；后者不能作为检索入口。`test-knowledge-orchestrator` 在宿主中独立编排。

RunbookLink 只挂接整个集合。不能因为集合可发现就认定全部 Skill 或工具都适用于选中资源，也不能把“可发现”当作已安装或已授权。

## 3. 按资源绑定定位条目

`access_bindings` 为本目录声明的业务字段，每项包含：

- `operation`：本资源上的操作，如“检索”“关系查询”“文档检索”。
- MCP/Skill 绑定使用 `runbook_ref`（集合的 domain、kind、name）和 `entry_ref`（`section=skills|toolkits`、条目 name，以及 Toolkit 下的 tool_name）。
- 仓库文件绑定使用 `access_mode=repository_files`，不含 `runbook_ref` 或 `entry_ref`；由当前检索编排直接处理。
- `selection_parameters`：集合、图谱、版本或仓库引用等资源特有参数。
- `binding_status`、`executable` 和 `pending_items`：宿主判断配置是否完整的约定。

外部能力声明只在集合中维护；实体保存引用和资源参数。仓库文件分支只保存仓库引用、路径和状态，不额外登记 Skill。多个资源可以共享条目，一个资源可以有多种操作。不得按列表顺序任取第一项。

[绑定解析脚本](../scripts/resolve-access.cjs) 接收 `{resource, models, operation?, repository_sources?, host_local_bindings?}` JSON 文件，`models` 为原生模型记录数组或 `{elements: [...]}`，`resource` 为查询得到的单条资源记录。仓库分支需提供 `repository_sources` 来源记录数组，可选 `host_local_bindings` 为宿主私有的“资源 ID → 本地绝对路径”对象。先将 JSON 字符串单元格解析为对象。脚本不查询 UModel、不解析用户意图、不执行外部调用；结果包含能力引用或仓库文件方式、资源选择参数、`ready|blocked` 和原因，不返回宿主私有路径。

```text
node <已安装Skill目录>/scripts/resolve-access.cjs <输入JSON文件>
```

MCP/Skill 的绑定与声明都必须为 configured 且允许执行；占位、悬空、歧义、自调用、未知状态或未经核实的挂接均阻断。脚本只识别无过滤条件或简单 resource_id 等值的 RunbookLink，遇到其他过滤表达式不能假定匹配。仓库文件无需 RunbookLink，检查绑定状态、来源身份、URL 或宿主本地绑定及相对路径；显式占位仍阻断。其 ready 仅表示输入配置通过检查，宿主仍要核对真实工具、仓库身份、路径、权限和适用范围。

## 4. 获取具体 Skill

从已解析的引用取得规范 ID：`<domain>@runbook_set@<set-name>@skills@<skill-name>`。先用真实实体上下文执行 `__list_method__()` 确认方法，再按明确 ID 取详情。以下查询使用占位手册声明，仅用于验证发现，不能执行该 Skill：

```json
{
  "workspace": "knowledge-map",
  "query": ".entity_set with(domain='知识地图', name='知识库') | entity-call list_skills(['知识地图@runbook_set@知识访问指引@skills@example-search-nv-at-mml-manuals'], true)",
  "entity_data": {
    "header": ["resource_id"],
    "data": [["kb:nv-at-mml"]]
  }
}
```

这里采用位置参数：第一项是 Skill ID 数组，第二项是 detail。按返回声明的真实名称加载宿主实现，无须 UModel 内嵌 files；现有要求内嵌 SKILL.md 的 `umodel-skill-runner` 不直接适用此名称解析路径。

普通 Query 结果按 header/data 解包。entity-call 外层可能只含一行 responseType/query/header/data；能力条目在内层表格，行可能使用 values，header/data 也可能编码为 JSON 字符串，需先解码。外层一行不代表发现一个 Skill。

## 5. 获取具体 MCP 工具

当前没有 `list_tools()`。从绑定指向的 RunbookSet 精确找到 Toolkit 和 tool，校验声明及工具 properties 的状态。`host_binding_ref` 是宿主连接别名；完整接入信息在 Toolkit 的 `configs.connection`，远程 MCP 包含传输方式、完整端点 URL 和认证方式/引用，本地 stdio 包含启动命令、参数及宿主环境变量引用。工具专用安装说明在 `configs.installation`；资源 Skill 使用 `skill_url` 与 `metadata.installation_*`。以宿主实际返回的即时工具 schema 构造查询参数，保留资源选择条件。

解析结果分别携带 `connection`、`installation` 与 `setup_guide`，配置、安装资料和平台可用性分开判断。配置完整但宿主缺能力时，按 [工具接入](tool-setup.md) 优先使用工具专用说明自动接入；资料不足再去已配置平台查找。共享指引为 `workspace-tool-setup`，直接从 `.umodel` 的 `spec.skills` 读取其 metadata 和内嵌 SKILL.md，或按明确 ID 使用 `list_skills` 查询。不能先要求安装该指引。

UModel 不会因记录 MCP 名称而自动代理外部 MCP。工具没有详情读取能力时应报告证据限制，不虚构读取操作。

## 6. 知识来源与仓库位置

业务系统、文档平台和代码仓统一归入“知识来源”，使用 `source_kind` 区分；当前实例为 BPCS（业务系统）和用例代码仓（代码仓）。保留原始 `resource_id`，不为同一 BPCS 再建一个资料源副本，也不要求独立“数据接口”实体。

```json
{
  "workspace": "knowledge-map",
  "query": ".entity with(domain='知识地图', name='知识来源') | project __domain__,__entity_type__,resource_id,display_name,source_kind,access_mode,access_bindings,access_binding_status | limit 20"
}
```

查询原始记录时读取来源自己的绑定，并将真实 `__domain__` / `__entity_type__` 上下文传给解析器；不可套用知识库的挂接。BPCS 已登记独立“问题单查询”MCP 占位绑定，端点和工具未核验，仍为 blocked。仓库来源自身没有直接查询绑定，代码知识通过知识库上的 repository_files 访问。案例库的 Wiki MCP 不能冒充 BPCS 原始问题单接口。

使用“存放于”关系取得仓库身份和相对路径，“来源于”用于解释血缘。返回多个位置时按用途和版本选择，不任取首项。

```json
{
  "workspace": "knowledge-map",
  "query": ".topo | graph-call cypher(`MATCH (kb:``知识地图@知识库`` {resource_id: 'kb:testcase-codedoc'})-[r:``存放于``]->(repo:``知识地图@知识来源``) RETURN kb.resource_id AS 知识库标识, repo.resource_id AS 仓库标识, repo.repository_url AS 仓库地址, r.content_relative_path AS 文档目录, repo.repository_url_status AS 地址状态 LIMIT 20`)"
}
```

配置完整后，当前 `test-knowledge-orchestrator` 按 [仓库访问参考](repository-access.md) 直接完成本地定位、必要获取和文档读取，无需发现或加载另一个 Skill。核对绑定的仓库引用、上述存放关系和路径一致；不可用的绑定不进入下载。共享模型不保存每个人的本地路径。

## 7. 登记状态与权威来源

本示例有四个知识库、两个知识来源、三个知识主题，一个共享 RunbookSet 和两个 RunbookLink；集合包含三个 MCP Toolkit（案例 Wiki、测试图谱、BPCS 原始问题单）、一个手册 Skill 声明和一个内嵌工具查找安装指引。代码仓知识使用仓库文件绑定，无独立 Skill。示例接入地址、手册安装信息和统一平台为占位。运行时重新查询状态，宿主安装按 [OpenCode 接入](opencode.md) 检查，不能据此推断外部检索已连通。

[占位绑定样例](access-bindings.example.json) 从当前仓库 `examples/knowledge-map/catalog.json` 生成，只用于审阅和测试，不能覆盖在线真实配置。`binding_status` 与 `executable` 是目录和宿主的消费约定，不是 UModel 内置执行开关。

原生定义以 `schemas/core/dataset/runbook_set.schema.yaml`、`schemas/includes/skill_config.schema.yaml`、`schemas/includes/toolkit.schema.yaml` 为准，发现行为以 Query Service 与 `internal/query/executor.go` 为准。名称声明、安装状态和真实检索成功必须分别报告。
