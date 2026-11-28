# 非问题分析：资源与能力模型

English: [Non-Problem Analysis: Resource and Capability Model](../../en/architecture/non-problem-analysis.md)

日期：2026-11-27。工作区：`non-problem-analysis`；领域显示名：非问题分析；内部标识：`non_problem`。

从宿主直接启动 `non-problem-analysis` Skill，输入现象、日志位置和可选的外部问题单引用。UModel 管理资源类型、外部入口和方法发现；分类、现象、案例及原因知识由统一 Wiki 维护；本次来源、证据、候选与检查记录保存在会话中，不要求录入问题单或问题实体。

## 1. 具体例子

用户提供：“连接步骤未完成，UE 日志在 A，基站日志在 B。”

1. 分别调用实际绑定的 UE 查询 Skill、基站查询 Skill，读取来源概要和有限范围的相关记录；不假定基站日志一定是 Excel。
2. 两份日志若都对应执行 R1 和目标 UE U1，且这些标识有可回读出处，可以建立资料范围关联。同目录或相近时间还不够。
3. 在已确认范围内，使用带连接/执行范围的事务键、消息方向等实际可用字段匹配事件。重复键或重传有歧义时保留候选，不取时间最近的一条。
4. 若有可信共同锚点，记录两侧时钟偏移、有效窗口和误差；没有时钟依据时可以分别观察，但不能计算可靠的跨源耗时。
5. 通过一个 Wiki MCP 检索案例与机制，提出可能解释；从代码仓选择适用检查，记录支持、反驳或未决。脚本失败和零命中不等于原因被排除。
6. 输出观测、证据位置、候选状态、未覆盖范围和下一步。证据不足时保持未决，不能把最后一个候选自动认作根因。

这个例子只是方法示意，不是已执行的真实日志分析。“非问题”是场景名称，不预设归属，也不排除 UE 缺陷。

## 2. 空间中的对象

| 类型 | 模型职责 | 不承担什么 |
|---|---|---|
| `knowledge_base` | 一个统一 LLM Wiki 入口 | 复制案例/机制正文或每页建节点 |
| `code_repository` | 分析代码仓的绑定索引 | 替代 Git 的代码、依赖和版本管理 |
| `diagnostic_script` | 可独立选择、可跨分类复用的检查入口 | 执行记录或原因断言 |
| `log_source` | 日志资源类型：描述 UE／基站输入并挂接查询能力 | 需要预先登记的实际日志路径 |

问题类型、故障分类、标准化现象、案例、原因项均在同一个 LLM Wiki 中维护，UModel 不再复制这些词条；统一入口不意味着丢失其业务语义。读取保留页面 ID、版本与章节定位。源码按故障对象/名称组织可以帮助定位，但文件夹层级不自动变成实体层级或适用性结论。

已移出 `issue`、`case`、`root_cause`，本轮继续移出 `problem_type`、`fault_category`、`phenomenon` 及依赖关系；不引入 `problem`、`analysis`、`attribution`、`evidence` 或候选实体。外部问题单是可选只读来源，其历史判断不自动成为本次已验证事实。

```mermaid
flowchart LR
  DS[诊断脚本] -->|实现于| REPO[分析代码仓]
  DS -->|参考知识| KB[统一 LLM Wiki]
  LOG[日志资源类型：路径运行时传入] -->|绑定| MAIN[主分析 Skill]
  LOG -->|UE 条件绑定| UE[UE 查询能力]
  LOG -->|基站条件绑定| BS[基站查询能力]
  DS -->|绑定| MAIN
```

图中的边表示资源引用和能力绑定，不表示因果。主 Skill 可以直接启动，不需要从任何实例绕行启动。

## 3. 日志怎么关联

四层结果分别保存，不能用后一层的猜测弥补前一层缺少证据。

| 层次 | 需要的依据 | 缺少依据时 |
|---|---|---|
| 执行/采集范围 | 有命名空间和出处的执行标识；采集元信息帮助找候选 | `candidate`；同目录、同采集 ID 不足以确认同一次执行 |
| 目标 UE | 两侧同一被分析 UE/连接上下文，或有出处且固定来源版本的映射 | 保留候选或冲突；UE 设备编号不必等于基站设备编号 |
| 时钟 | 时基、时区、单位、共同锚点、偏移、误差与有效窗口 | 不给跨源时间差；保留各自时间线 |
| 事件 | 在已确认执行/目标范围内的带作用域关联键与原始定位 | 重复键标记歧义；没有对应记录不等于事件未发生 |

范围状态为 `verified`、`candidate`、`conflicting`。同一命名空间中的执行或目标标识冲突不得被目录线索覆盖；不同命名空间须显式映射。同次执行可包含多份采集资料，不要求采集 ID 必须相同。

辅助程序 [correlate-logs.cjs](../../../skills/non-problem-analysis/scripts/correlate-logs.cjs) 只消费查询 Skill 已取得并规范化的结构化结果，不读取原日志、不调用外部服务、不写图谱、不确认根因。完整输入契约见 [log-correlation.md](../../../skills/non-problem-analysis/references/log-correlation.md)。

时钟公式为 `target_time = source_time + offset_ms`。输出时间差区间包含 `uncertainty_ms`，但不自动等于网络时延。源版本改变、锚点超出窗口或存在多个适用对齐结论时，旧时间差不可复用。时间回绕、跨日和时区转换由真实查询适配契约负责，不能靠最近时间戳猜测。

运行时输入或查询结果中的 `collection_ref`、`execution_ref`、`device_ref` 用于缩小范围，不是关联已验证的证明。当前空间不预存日志实例，原有 7 份模拟日志已移出；真实日志路径直接交给查询 Skill。本次 `association_status` 和依据留在会话/报告中，不写成日志文件的永久属性。

## 4. 查询 Skill 与唯一绑定文件

UE、基站各使用已有查询 Skill。主 Skill 不再计划新建基站 Excel 读取器；`base_station_excel` 仅作为来源类型兼容值；旧模拟记录只留在历史快照中，格式兼容不表示真实能力存在。

真实名称/路径尚未提供，用户明确要求先占位。只编辑 [access-bindings.json](../../../skills/non-problem-analysis/references/access-bindings.json)：

| 角色 | 待填字段 |
|---|---|
| `ue_log_query` | `name`、`contract_ref`、`status` |
| `base_station_log_query` | `name`、`contract_ref`、`status` |
| `wiki_search` / `wiki_read` | 同一 `server`，分别填写真实 `tool`、`contract_ref`、`status` |
| `analysis_repository` | `url`、`ref`、`index_path`、`status` |

填入真实值、核对契约后设置 `status=ready`。`configured` 只表示字段齐全，安装、版本、权限和连接仍由宿主核验。占位、空名称、模拟 URL 均不执行；缺某个入口时继续不依赖它的分支。

模型中 `query-ue-logs` / `query-base-station-logs` 是能力目录键，不是伪造的实际 Skill 名称。UE 条件为 `source_kind='ue'`，基站条件为 `base_station` 或兼容 `base_station_excel`。没有上下文的方法发现不能作为调用授权或侧别选择。

内嵌包不复制可变绑定值，按 `binding_ref` 找到宿主的同一文件，避免读取旧副本。无法定位就报告缺口。模型中的 `execution_enabled` 是宿主约定元数据，不是 UModel 执行开关。

## 5. 候选与脚本执行

在会话维护 `sources[]`、`observations[]`、`hypotheses[]`、`checks[]` 和缺口。资源/脚本索引可以读取，分类知识直接查 Wiki，日志路径在本次调用中传入，不要求 EntityStore 写入。需要续查或文件交付时才保存 `context.json`、`evidence.jsonl`、`report.md` 等普通产物，宿主负责访问范围和保留期限。

每个候选记录解释目标、提出依据、适用条件、支持证据、反证、未决条件及下一项有区分力的检查。按区分度、执行成本和资料可得性选择检查，不必机械逐项串行；一次检查可影响多个候选，分别解释结果。候选可新增、可并存，也可以全部未决。

执行前固定仓库、实际 commit、相对入口、输入输出契约、适用故障分类、依赖与副作用。模型索引不替代仓库契约；路径改名不应改变业务身份，同一脚本可适用多个 Wiki 分类，其依据保留在 Wiki 或仓库契约中，不在 UModel 再建分类边。占位脚本空入口不可执行，无适用脚本仍可人工核验原始证据。

- 读取区分成功、部分读取、零命中、文件缺失、无权限、格式不支持和解析失败；保留查询条件、覆盖、分页/截断及未解析部分。
- 候选区分支持、反驳和未决。反驳须满足适用前提且覆盖足够；脚本异常、`false` 或零命中不能单独构成反证。
- 确认原因须有针对解释目标的充分证据，说明因果角色和边界；“只剩一个”不成立。
- 原始日志、问题单和 Wiki 保持来源判断；自动分析不发布知识。新案例或原因项仍需独立审查。

来源或脚本版本变化时重新验证受影响的关联、检查和结论。只有指纹/版本足以证明同一来源时才复用；路径加修改时间是弱身份。精确契约见 [analysis-contract.md](../../../skills/non-problem-analysis/references/analysis-contract.md)。

## 6. UModel 边界与实现

模型定义与运行时实体是两层。UModel 可接收动态数据，但不要求每次分析先建业务实例。本方案使用公共 `.umodel`、`.entity`、`.topo` 读取；类型级 `entity-call list_skills()` 用于方法发现。临时 `entity_data` 是 `{header:[...],data:[[...]]}` 表格，不自动持久化。

Query Service 是公共读路径；AgentGateway 提供元数据和能力目录，不代替宿主执行 Skill。日志查询、Wiki MCP 和脚本执行归宿主，主 Skill 负责组织。未新增查询源或绕过公共接口。

- [主 Skill](../../../skills/non-problem-analysis/SKILL.md)：直接启动、能力解析、关联及候选检验。
- [模型包与查询](../../../examples/non-problem-analysis/README.zh-CN.md)：13 个模型元素、3 个资源占位实体、2 条资源关系、24 条查询断言；不包含日志实例。
- [生成器](../../../examples/non-problem-analysis/build-pack.mjs)：从不可变 v5 基线及当前 Skill 源码生成 v6 包，不写服务。
- [迁移程序](../../../examples/non-problem-analysis/migrate.mjs)：默认预览；显式应用时先快照、完整验证，再定向迁移并回读核验。

迁移拒绝删除未知、非模拟或基线后修改的退役记录。三方合并保留不相关字段和目录项，冲突时停止。写入不是数据库级事务；失败记录当前状态，恢复前先检查报告，禁止盲目重试。普通 `validate.mjs --seed` 只增量补齐，不承担退役删除。

## 7. 验收与剩余工作

本地契约测试覆盖关联、时钟、歧义、版本失效、绑定占位和迁移保护。模型以公共验证与在线查询回放核验；当前证据见 [迁移报告](../../../examples/non-problem-analysis/validation/resource-migration.json)、[在线查询报告](../../../examples/non-problem-analysis/validation/latest.json) 和本轮实际命令输出。旧版报告只保留为历史基线。

真实集成仍待填写绑定并使用授权脱敏资料验证：两侧查询、同执行不同 UE、跨执行、重复键/重传、无法对时、部分覆盖、Wiki 精确引用、脚本 commit/契约与副作用。占位和模拟测试通过不证明真实取数成功。脚本仓未提供，不编造脚本或故障结论。

完成真实接入后才验收“现象→两侧证据→知识/脚本检验→可回读结论”全流程；日志路径、单号和类别均不要求预先建图。
