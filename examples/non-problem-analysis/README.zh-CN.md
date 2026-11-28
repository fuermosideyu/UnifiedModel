# 非问题分析资源模型与主 Skill

English: [Non-Problem Analysis Resource Model and Main Skill](README.md)

工作区 `non-problem-analysis`；领域标识 `non_problem`，显示为“非问题分析”。设计见[资源与能力模型](../../docs/zh/architecture/non-problem-analysis.md)。

v6 将问题类型、故障分类、标准化现象统一交给 LLM Wiki，不在 UModel 重复建词条。UModel 保留知识入口、代码仓、诊断脚本和日志资源类型，主分析 Skill 直接在宿主启动。

## 1. 当前结构

| 内容 | 数量 | 用途 |
|---|---|---|
| EntitySet | 4 | 知识库、分析代码仓、诊断脚本、日志资源类型 |
| EntitySetLink | 2 | 诊断脚本实现于代码仓、参考统一知识库 |
| RunbookSet | 3 | 主 Skill 实际包、UE 查询能力目录、基站查询能力目录 |
| RunbookLink | 4 | 日志主分析、UE 条件查询、基站条件查询、脚本分析指引 |
| 资源占位实体 | 3 | 同一 Wiki、分析代码仓、诊断脚本，各一个 |
| 资源关系实例 | 2 | 脚本实现仓库及知识参考 |
| 日志实例 | 0 | 分析时传入路径；不要求预先登记 |
| 在线查询断言 | 24 | 退役词条、类型方法发现、临时路径不入库、资源关系与新版 Skill |

`non_problem.log_source` 保留内部键，显示名改为“日志资源类型”。它是描述输入和绑定查询能力的类型定义，不是日志台账。此前 7 份模拟日志已清理；模型包也不再写入这些样例。未知或真实日志记录不在这次清理范围内。

问题单、问题、案例、原因项、分析、归属和证据实体均不恢复。分类、现象、案例和原因机制从同一个 Wiki 检索；脚本适用性按 Wiki 与仓库契约核对，不从目录名推定。

## 2. 每次分析如何输入

例如：“连接步骤失败，UE 日志在 A，基站日志在 B。”

主 Skill 分别调用已有的两侧查询 Skill，在会话中核对执行、目标 UE、时钟和事件，再检索 Wiki、选择脚本并检验候选。日志位置直接作为查询参数，不调用 EntityStore 登记。需要续查或交付时，在普通报告中保留位置、版本和证据定位。

模型方法发现也可使用未登记输入：

```json
{"query":".entity_set with(domain='non_problem', name='non_problem.log_source') | entity-call list_skills()","entity_data":{"header":["source_kind","raw_path"],"data":[["ue","本次提供的日志位置"]]}}
```

`entity_data` 只是查询上下文，不自动写入图谱。没有实体实例也能发现方法；主 Skill 本身仍可直接启动。

## 3. 唯一外部配置

[主 Skill](../../skills/non-problem-analysis/SKILL.md) 和[绑定文件](../../skills/non-problem-analysis/references/access-bindings.json)继续沿用。外部入口仍按用户要求占位，本轮没有更改这些配置值：

- `ue_log_query` / `base_station_log_query`：真实 Skill 名称和契约位置。
- `wiki_search` / `wiki_read`：同一 MCP server 的实际搜索和读取工具。
- `analysis_repository`：仓库地址、ref 和仓库内相对索引路径。
- 核对实际契约后设置 `status=ready`；`configured` 不表示连接已经验证。

```bash
node skills/non-problem-analysis/scripts/resolve-bindings.cjs skills/non-problem-analysis/references/access-bindings.json
node skills/non-problem-analysis/scripts/correlate-logs.cjs /path/to/normalized-results.json
```

模型内嵌包不复制可变绑定值，按 `binding_ref` 使用宿主的同一配置。日志关联辅助脚本只处理两侧查询结果，不读取原始日志、不调用外部能力、不确认根因。契约见 [access.md](../../skills/non-problem-analysis/references/access.md) 与 [log-correlation.md](../../skills/non-problem-analysis/references/log-correlation.md)。

## 4. 生成、迁移与检查

从仓库根目录执行，使用已有 UModel 服务和支持内置 fetch 的 Node.js：

```bash
node examples/non-problem-analysis/build-pack.mjs
node examples/non-problem-analysis/validate.mjs --offline
node --test examples/non-problem-analysis/migrate.test.mjs skills/non-problem-analysis/tests/contracts.test.cjs
node examples/non-problem-analysis/migrate.mjs
node examples/non-problem-analysis/migrate.mjs --apply
node examples/non-problem-analysis/validate.mjs --seed
node examples/non-problem-analysis/validate.mjs
```

生成器使用不可变 [v5 快照](validation/resources-v5-before.json) 和当前 Skill 源码生成 v6。迁移默认只预检；`--apply` 才写入原空间。它移出 7 个旧模型定义、4 个模拟分类/现象记录、7 个已列明的模拟日志记录和 5 条依赖关系；保留 3 个资源占位及其 2 条关系。

完整目标模型先经公共验证。删除只针对明确范围内且与基线一致的模拟记录；真实记录、未知依赖、修改冲突会停止。三方合并保留不相关字段。应用前保存快照并复读，应用后核验保留性；跨请求不具备事务性，失败时先检查报告再恢复，不能盲目重试。

`--url` 可指定服务，迁移目标固定为 `non-problem-analysis`；`--report` 可保留独立报告。普通 `--seed` 只增量补齐资源占位，不删除数据、不添加日志样例。重复执行应为零写入。

主 Skill 源码后续升级时需重新生成并使用明确的新版本迁移，不覆盖历史快照来绕过冲突。默认 quickstart、服务核心和 Web UI 不属于本次改动。

## 5. 验证证据

- [本轮迁移报告](validation/resource-migration.json)：实际变更、回读和保留性。
- [在线查询报告](validation/latest.json)：24 条查询与方法发现断言。
- [重复执行报告](validation/resource-replay.json)：迁移写入为零。
- [离线报告](validation/offline.json)：模型、字段、引用和 fixture 一致性。

v4/v5 的 `capability-migration*.json`、`replay.json`、旧截图及更早报告仅作为历史证据。当前模型通过公共批量元素接口写入，不是单元素 YAML import。显示名扩展字段与实验性 Skill 的 schema 提示保留在报告中。

真实两侧查询 Skill、Wiki MCP 和脚本仓仍待接入。模型/模拟验证通过不等于真实取数或因果分析成功。
