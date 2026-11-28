# 知识地图工作区

English: [Knowledge-map workspace](README.md)

工作区 `knowledge-map`、域“知识地图”。目录登记知识资源、资料来源和访问声明，宿主 Agent 执行检索；不复制 Wiki、RAG 或图谱正文。

## 当前结构

- 3 个 EntitySet：知识库、知识来源、知识主题；不再单列业务系统、原始资料源或数据接口。
- 3 个 EntitySetLink，9 个资源实体，8 条资源关系。
- 1 个 RunbookSet“知识访问指引”，含 3 个 MCP Toolkit（案例 Wiki、测试图谱、BPCS）和 2 个 Skill 条目（手册检索声明、工具查找安装指引）。
- 2 个 RunbookLink：知识库、知识来源各自挂接同一个“知识访问指引”。
- 4 个知识库各自保存 `access_bindings`：MCP/Skill 绑定指定集合和条目，仓库文件绑定指定访问方式、仓库引用和路径；均保留操作和状态。
- `test-knowledge-orchestrator` 是宿主编排入口，内含仓库文件分支，直接使用 Git/文件工具，无独立代码仓访问 Skill。

| 知识库 | 访问入口 | 当前状态 |
|---|---|---|
| 非问题案例库 | 案例 MCP Toolkit / 检索工具 | 假名称占位，阻断执行 |
| 测试设计领域知识图谱 | 图谱 MCP Toolkit / 查询工具 | 假名称占位，阻断执行 |
| NV / AT / MML 知识库 | 手册检索 Skill | 假名称占位，阻断执行 |
| 用例代码仓知识 | `test-knowledge-orchestrator` 内的仓库文件分支 | 仓库地址占位；真实获取与读取未验证 |

知识主题按“测试设计、测试开发、测试执行”划分，允许一个知识库覆盖多个主题。按用途的初始关联如下，新增归类关系标记为 proposed：

| 知识主题 | 覆盖该主题的知识库 |
|---|---|
| 测试设计 | 测试设计领域知识图谱 |
| 测试开发 | 用例代码仓知识、NV / AT / MML 知识库 |
| 测试执行 | 非问题案例库、NV / AT / MML 知识库 |

“本地手册（PDF / Word / CHM）”独立资料源节点及其来源关系已移除；NV / AT / MML 知识库保留。

## 知识来源与访问能力

| 知识来源 | 来源类型 | 稳定资源标识 |
|---|---|---|
| BPCS问题确认单系统 | 业务系统 | `system:bpcs` |
| 用例代码仓 | 代码仓 | `source:testcase-repository` |

具体文档平台也可作为知识来源，目前未登记实例。“来源于”表示知识依据的出处，“存放于”表示知识内容所在位置；代码仓可同时承担两种角色，`codedoc/` 路径保持不变。

来源通过自身 `access_bindings` 引用查询、读取、下载等实际 MCP/Skill 能力，不需要另建数据接口实体。BPCS 的“问题单查询”已登记 MCP 占位绑定；仓库来源无直接查询绑定。不能用案例 Wiki 的检索入口冒充 BPCS 原始问题单查询。共享 RunbookSet 可发现不表示其中全部条目适用于来源。

## 工具接入与安装

- MCP Toolkit 的 `configs.connection` 登记完整端点 URL、传输方式和认证引用；`configs.installation` 登记该服务的接入说明与文档地址。本地 stdio 另需可信包地址、固定版本和启动命令。配置由同一服务的工具共享。
- 资源 Skill 可使用原生 `skill_url` 和 `metadata.installation_*` 登记包地址、固定版本与专用说明；实际实现仍由宿主安装、加载。
- 同一 RunbookSet 中的 `workspace-tool-setup` 显示为“工具查找安装指引”，正文直接读取，无需先安装。其 metadata 统一保存 xx平台、平台地址、状态与安装提示词占位；不得作为知识库检索入口。
- 编排优先复用已可用工具；缺失时先用工具专用说明，资料不足再按有效平台指引查找。宿主在任务授权和权限范围内自动安装/注册，重新发现并核验后继续查询。占位信息不执行，计划模式不安装，配置写入不等于调用成功。

知识库选择依据是内容描述、知识主题与适用范围，不是工具是否已安装；计划保留匹配依据。细节见 [设计 3.6 与 4.1](../../docs/zh/architecture/test-knowledge-orchestrator.md) 和 [工具接入参考](../../skills/test-knowledge-orchestrator/references/tool-setup.md)。

## 文件与权威来源

| 文件 | 用途 |
|---|---|
| [catalog.json](catalog.json) | 权威资源目录、能力声明、访问绑定和关系；真实信息在此替换 |
| [catalog.cjs](catalog.cjs) | 构建原生模型与稳定的资源身份；校验引用 |
| [model.json](model.json) | 生成的原生 UModel 模型载荷，不手工修改 |
| [workspace.cjs](workspace.cjs) | 构建、校验、迁移、在线回读；只使用公共 REST 和 Query Service |
| [queries.json](queries.json) | 资源、访问声明、精确 Skill 和仓库关系查询示例 |
| [migration/previous-models.json](migration/previous-models.json) | 迁移前的模型基线，用于识别旧定义及阻止覆盖未知变更 |
| [migration/retired-graph.json](migration/retired-graph.json) | 本次明确退役的旧资料源、旧主题及关系快照；不自动删除目录外对象 |
| [migration/source-unification.json](migration/source-unification.json) | 统一来源的旧类型/身份映射及退役定义；保持逻辑资源标识，核验后迁移原生实体地址 |
| [access.test.cjs](access.test.cjs) | 条目选择、占位阻断、跨库隔离与迁移保护测试 |

旧的用户可视化目录保留历史产物。后续只从当前仓库更新本工作区，不再运行旧目录的导入脚本。

## 构建与使用

在仓库根目录执行，需要 Node.js 和已运行的 UModel 服务。默认 API 为 `http://localhost:8080`，可用环境变量 `UMODEL_ADDR` 覆盖。

```powershell
node examples/knowledge-map/workspace.cjs build
node examples/knowledge-map/workspace.cjs validate
node --test examples/knowledge-map/access.test.cjs
node examples/knowledge-map/workspace.cjs apply
node examples/knowledge-map/workspace.cjs verify
```

`build` 生成 `model.json` 和 Skill 内的审阅样例；`validate` 只校验原生模型。`apply` 在确认目录所有权和模型基线后写入差异，先回读目标模型、资源和关系，再移除明确退役的旧记录；资料源或主题删除严格限于退役清单，并先删除其已审阅关系。存在记录变动或未审阅附加关系时停止；其余已有关系不重写。重复 apply 不产生写入。

来源统一保留 `resource_id`，原生 `__entity_id__` 随实体类型迁移，三条来源/存放关系同步改指。迁移复制附加业务属性和首次观测时间，不复制 Query Service 的 `src` / `dest` / `relation` 计算字段。存在未登记的旧类型实体、数据接口实例、外部模型引用或额外关系时，先停止审阅，不随旧类型一起删除。

快照、回读结果和最后成功登记清单写入仓库 `.run/knowledge-map/`，其中 `last-applied.json` 支持后续真实配置替换。遇到失败先检查 `last-error.json` 和当前状态，不盲目重放。当前服务使用内存存储，重启后需重新 apply；本包可重建目录，不能恢复外部知识库正文。

## 接入真实能力

1. 在 `catalog.json` 的 RunbookSet 中替换真实 MCP server/tool、完整连接地址/传输方式、认证引用和安装说明；手册 Skill 补真实名称、包地址、固定版本及安装步骤，核对实际契约。代码仓无需登记独立 Skill。
2. MCP/Skill 绑定同步修改 `access_bindings.entry_ref` 和选择参数。仓库文件绑定保持 `access_mode=repository_files`，核对仓库引用和相对路径，并配置仓库资料源的真实 URL、地址状态；本机路径保留在宿主配置。
3. 在统一指引 metadata 替换 `platform_name/platform_url/installation_prompt`，核验后标记 `platform_status=configured`。已有能力或完整专用安装信息不依赖平台就绪；否则平台缺失会阻断补齐工具。
4. 核验后分别设置连接、安装资料、能力声明及资源绑定的状态。声明 metadata/properties 的 `executable` 用字符串 `"true"`；资源绑定用布尔 `true`。安装资料状态与当前工具能否使用分开；仓库文件只检查自身绑定、来源和宿主工具。
5. 运行 build、validate、测试及 apply，再验证实际宿主接入和只读检索。解析器 `ready` 不代表工具已安装或权限已通过。

占位工具会出现在原生发现结果中，便于审阅。`binding_status` 和 `executable` 是本目录与宿主的消费约定，UModel 不自动执行这些声明，也不自动实施这些开关。编排 Skill 和解析器必须检查它们；禁止调用假名称、向 `example.invalid` 下载或把占位选择参数提交给后端。

RunbookLink 只挂接整个集合。Skill 可通过明确 ID 使用 `list_skills([id], true)` 查询；MCP 工具通过 `.umodel` 读取 Toolkit 后按绑定定位。仓库文件分支直接解析来源和路径，不查找集合内 Skill。集合内所有条目可见不表示全部适用于当前资源。

## 验证边界

当前目录为 9 项模型定义、9 个资源实体与 8 条关系，原生模型校验和精确 Skill ID 回读已通过。`skills` 与 `toolkits` 字段在当前 schema 中仍标记 experimental。OpenCode 安装独立核验；未修改发布插件、连接真实 MCP/RAG 或下载真实代码仓。

设计：[知识检索与访问分层](../../docs/zh/architecture/test-knowledge-orchestrator.md)。实现：[编排 Skill](../../skills/test-knowledge-orchestrator/SKILL.md)、[其仓库访问参考](../../skills/test-knowledge-orchestrator/references/repository-access.md)。
