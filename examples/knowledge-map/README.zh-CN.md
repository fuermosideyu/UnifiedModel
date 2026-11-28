# 知识地图工作区

English: [Knowledge-map workspace](README.md)

工作区 `knowledge-map`、域“知识地图”。目录登记知识资源、资料来源和访问声明，宿主 Agent 执行检索；不复制 Wiki、RAG 或图谱正文。

## 当前结构

- 5 个 EntitySet：知识库、业务系统、数据接口、原始资料源、知识主题。
- 4 个 EntitySetLink，9 个资源实体，8 条资源关系。业务 API 尚无实例。
- 1 个 RunbookSet“知识访问指引”，含 2 个 MCP Toolkit 和 1 个手册 Skill 声明。
- 1 个 RunbookLink“知识库挂接知识访问指引”。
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

“本地手册（PDF / Word / CHM）”独立资料源节点及其来源关系已移除；NV / AT / MML 知识库保留。资料源节点现仅登记用例代码仓，BPCS 仍为业务系统节点。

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

快照、回读结果和最后成功登记清单写入仓库 `.run/knowledge-map/`，其中 `last-applied.json` 支持后续真实配置替换。遇到失败先检查 `last-error.json` 和当前状态，不盲目重放。当前服务使用内存存储，重启后需重新 apply；本包可重建目录，不能恢复外部知识库正文。

## 接入真实能力

1. 在 `catalog.json` 的 RunbookSet 声明中替换真实 MCP server/tool 或手册 Skill 名称，并核对实际 schema；代码仓无需登记独立 Skill。
2. MCP/Skill 绑定同步修改 `access_bindings.entry_ref` 和选择参数。仓库文件绑定保持 `access_mode=repository_files`，核对仓库引用和相对路径，并配置仓库资料源的真实 URL、地址状态；本机路径保留在宿主配置。
3. 只有配置核验完成，才把声明及资源绑定改成 `configured` 和允许执行。声明 metadata/properties 为字符串 `"true"`；资源绑定 `executable` 为布尔 `true`。仓库文件分支没有集合内声明，只检查自身绑定、来源和宿主工具。
4. 运行 build、validate、测试及 apply，再做真实只读检索。目录解析器的 `ready` 仍不代表宿主工具已安装或访问权限已通过。

占位工具会出现在原生发现结果中，便于审阅。`binding_status` 和 `executable` 是本目录与宿主的消费约定，UModel 不自动执行这些声明，也不自动实施这些开关。编排 Skill 和解析器必须检查它们；禁止调用假名称、向 `example.invalid` 下载或把占位选择参数提交给后端。

RunbookLink 只挂接整个集合。Skill 可通过明确 ID 使用 `list_skills([id], true)` 查询；MCP 工具通过 `.umodel` 读取 Toolkit 后按绑定定位。仓库文件分支直接解析来源和路径，不查找集合内 Skill。集合内所有条目可见不表示全部适用于当前资源。

## 验证边界

当前目录为 9 个资源实体与 8 条关系，原生模型校验和精确 Skill ID 回读已通过。`skills` 与 `toolkits` 字段在当前 schema 中仍标记 experimental。未全局安装检索 Skill、修改发布插件、连接真实 MCP/RAG 或下载真实代码仓。

设计：[知识检索与访问分层](../../docs/zh/architecture/test-knowledge-orchestrator.md)。实现：[编排 Skill](../../skills/test-knowledge-orchestrator/SKILL.md)、[其仓库访问参考](../../skills/test-knowledge-orchestrator/references/repository-access.md)。
