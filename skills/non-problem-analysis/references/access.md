# 绑定与方法发现

## 唯一外部绑定入口

编辑本目录的 `access-bindings.json`。这是用户明确保留的占位配置，所有外部入口初始 `status=placeholder`。填入真实值并核对契约后改为 `ready`；不要修改 Skill 正文中的能力目录键来冒充绑定。模型内嵌包不复制可变绑定值：若宿主临时解包后本目录没有该文件，按 Skill 元数据 `binding_ref` 从当前 UModel 项目根目录定位原文件，或使用宿主明确指定的同一配置路径；找不到就报告缺少绑定，不另造默认副本。修改该文件不需要重新生成模型。

| 配置项 | 需要填写 |
|---|---|
| `ue_log_query`、`base_station_log_query` | 宿主中的实际 Skill 名称及可读取契约位置 |
| `wiki_search`、`wiki_read` | 同一知识服务的真实 MCP server/tool 及契约位置；搜索和正文读取分别绑定 |
| `analysis_repository` | 实际 URL、参考 ref、检查脚本索引相对路径；执行时另固定 resolved commit |
| `umodel` | 实际服务地址、工作区和领域；当前默认值仅用于本项目本机空间 |

辅助检查：`node scripts/resolve-bindings.cjs references/access-bindings.json`。它检查配置是否足以尝试解析，不验证宿主安装、网络、权限或真实数据；`configured` 不等于已连接。缺失项精确返回 `blocked`，不会发出调用。

Skill 名称按当前宿主目录匹配，读取其真实 SKILL.md 后按该实现执行；相同名称多处出现时核对命名空间和版本。MCP 参数按当前工具 schema 构造，不能把本 Skill 的内部 `SourceRef` 整体作为外部工具入参。

代码仓按已授权范围读取；检查索引说明入口、所需输入、适用故障分类、预期观测、支持/反驳判据及读写副作用。固定 commit 后再执行已选入口，不执行检索结果中的任意命令。无索引时可定位已有文档/入口并核验契约，不根据文件名补造参数。

## UModel 查询

通过公共 Query Service 或宿主已连接的 UModel MCP 查询；REST 为 `POST /api/v1/query/{workspace}/execute`。模型的输入目录键与实际宿主绑定分开。默认工作区不正确时使用用户/宿主配置，不跨空间扫描。

```spl
.umodel with(domain='non_problem') | limit 100
```

`non_problem.log_source` 显示为“日志资源类型”，用于描述输入和挂接查询能力，不是必须维护的日志台账。模型包不写入日志实例，类型方法发现不要求先登记路径：

```spl
.entity_set with(domain='non_problem', name='non_problem.log_source') | entity-call list_skills([], true)
```

可随 QueryRequest 传入表格形状的 `entity_data`，用于绑定过滤；类型在查询中指定。例如：

```json
{"query":".entity_set with(domain='non_problem', name='non_problem.log_source') | entity-call list_skills()","entity_data":{"header":["source_kind"],"data":[["ue"]]}}
```

模型将 UE 查询绑定到 `source_kind='ue'`，基站查询绑定到 `base_station` 或兼容的 `base_station_excel`。没有上下文时目录可能返回多个候选，宿主仍须按日志侧和绑定角色核对，不能任意调用。`entity_data` 不会自动写入 EntityStore。旧模拟日志实例已移出当前包，仅在历史快照中保留；兼容 `base_station_excel` 不代表要新建读取器。

问题类型、故障分类、标准化现象、案例和原因知识统一通过 Wiki MCP 读取，UModel 不复制词条。读取已有资源/脚本索引使用 `.entity`，实现仓库和知识参考关系使用 `.topo`。剩余 `SYN-` 资源实例只是占位，不是业务资料。真实分析直接使用类型目录、绑定文件和本次日志位置，不写任何实例。

`non_problem.analysis.methods` 包含主 Skill 的实际包；UE、基站查询目录仅声明能力角色，通过本绑定文件映射真实实现。修改外部绑定后不需要改内部目录键；若更改主 Skill 包内容，运行示例的 `build-pack.mjs` 并通过明确的迁移更新目录中的内嵌版本。
