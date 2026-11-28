# 测试知识检索 Skill 检视与 OpenCode 试用

2026-11-27：保留一个 `test-knowledge-orchestrator` 编排入口，代码仓访问仍是其内部流程。优先修正入口选择、执行边界和宿主可用性，不新增通用调度框架。

## 官方实践与检视点

| 检视点 | 采用的实践 | 本次检查与调整 |
|---|---|---|
| 能否正确触发 | Agent Skills 规范要求描述任务和使用时机 [1] | 描述加入案例、图谱、NV/AT/MML、codedoc 关键词与不适用场景 |
| 是否按需读取 | 官方 PDF Skill 把表单等分支放入独立参考 [3] | 入口增加“当前需要 → 参考”表；安装后路径相对 Skill 根目录 |
| 易错判断能否确定执行 | Anthropic 按任务脆弱程度控制自由度 [2] | 入口绑定交给解析器；修复重复操作和访问方式错配会误返回 ready 的问题 |
| 是否有完整停止与结果规则 | 结合官方工作流、反馈检查建议 [2] | 区分计划与执行；补默认调用预算、重试上限、状态语义与输出例子 |
| 是否在真实任务中评估 | 官方强调实际模型与任务评测 [2] | 增加正反触发、依赖、失败、范围和证据场景，未冒充已完成模型评测 |
| 宿主是否实际加载 | OpenCode V1 的目录、权限与 skill 工具契约 [4] | 补 OpenCode 安装/试用参考；使用本机 discovery 验证，不以复制成功替代发现验证 |

这些是本项目的检视标准，不是“优秀 Skill 排名”。官方例子提供组织方式，不证明其在我们的任务上已有量化优势。

## 修复的具体问题

1. 同一资源、同一操作出现两条绑定时，原解析器返回两个 ready。现在两条均 blocked，保留不同操作各自合法绑定的能力。
2. MCP 资源错误引用 Skill 条目时，原解析器可能 ready。现在资源方式、绑定方式和条目类别必须一致，反向错配同样阻断。
3. 原入口没有明确分离“只给计划”，也没有可直接使用的 OpenCode 试用路径。现在规划模式只发现地图，不触发外部检索或下载。

`ready` 仍只表示配置校验通过；工具安装、权限与实际检索单独确认。没有添加独立仓库 Skill，也没有把编排 Skill 放进 RunbookSet。

## 评测与证据分层

- 解析器与目录回归：`node --test examples/knowledge-map/access.test.cjs`。
- 实际目录查询：`node examples/knowledge-map/workspace.cjs verify`，走现有本地 UModel；不重启内存服务。
- 宿主安装：对比全部文件哈希，并用 `opencode debug skill` 确认名称与位置。
- 模型行为：[skill-evals.json](../../../examples/knowledge-map/skill-evals.json) 提供 14 个场景，覆盖专用说明接入、平台补充安装、会话重载失败与内容相关性。固定模型、工具夹具与版本，独立会话运行并保存工具轨迹；目前标记为未运行。
- 真实外部接入：案例 MCP、图谱 MCP、手册 Skill 与仓库仍为占位，不能报告 Wiki/RAG/代码检索成功。

静态和确定性测试不等于触发准确率、端到端成功率或耗时改善。使用实际 OpenCode 模型跑场景后，再依据错误轨迹迭代，避免只增加规则。

2026-11-27 本次验证：22 项 Node 测试、8 条在线目录查询、Skill 格式验证、91 个本地链接与中英文代码块一致性检查通过。8 个安装文件与源文件哈希一致，OpenCode 原生发现命中唯一目标位置；从临时目录执行已安装解析器，也正确阻断占位仓库。原 OpenCode 配置文件哈希未变。

没有运行模型行为评测或真实上游检索。未运行 `make guard` / `make test-service`：本次未改公共 API、服务边界、Query Service、MCP 服务或 Web UI。已有无关脏文件保持原状；`git diff --check` 通过。

## 安装与首轮试用

2026-11-28 更新：工具声明补完整 MCP 连接信息与专用安装说明；同一 RunbookSet 增加可直接读取的工具查找安装指引。编排优先工具专用信息，缺失再查统一平台，接入后重新发现与验证；计划模式不安装。内容描述、主题和范围作为资源选择依据，访问方式与安装状态不代替相关性。

本次通过 38 项 Node 测试、12 条在线目录查询（含内嵌指引正文和 metadata 回读）、Skill 结构校验、153 项示例原生校验及中英文代码块一致性检查。工作区第二次 apply 为 0 次写入。OpenCode 1.19.5 发现更新后的同名 Skill，9 个安装文件与源文件哈希一致，配置文件哈希未变；备份和验证记录保存在 `.run/knowledge-map/tool-setup-20261128/`。未运行真实 MCP/Skill 安装、上游检索或模型行为评测，实际地址、包与平台仍占位。未改核心 API、服务、查询和 MCP 实现，未运行服务级 guard/test。

本机 OpenCode 实测为 1.19.5，采用 V1 发现规则。全局安装目标为 `~/.config/opencode/skills/test-knowledge-orchestrator/`；复制完整目录，不修改 provider、模型、权限或 MCP 配置。

操作与可复制试用提示见 [OpenCode 接入参考](../../../skills/test-knowledge-orchestrator/references/opencode.md)。本机配置没有 UModel MCP 时，试用明确给出本地 REST 地址和工作区，先验证发现、选择、依赖和占位阻断。

仓库源文件是维护入口。更新后重新同步完整 Skill，并核验 discovery 指向预期副本；同名旧副本先保留可恢复备份。安装不会自动补全真实接入信息。

## 调研来源

2026-11-27 查阅以下一手来源：

1. [Agent Skills Specification](https://agentskills.io/specification)：触发描述、文件布局、渐进加载和验证。
2. [Anthropic Skill authoring best practices](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices)：自由度、工作流、反馈与评测。
3. [Anthropic PDF Skill](https://github.com/anthropics/skills/blob/main/skills/pdf/SKILL.md)：具体任务触发与分支参考示例。
4. [OpenCode V1 Agent Skills](https://opencode.ai/v1/docs/skills/)：目录发现、frontmatter、skill 工具与权限。

设计背景见 [测试知识检索编排](../architecture/test-knowledge-orchestrator.md)。
