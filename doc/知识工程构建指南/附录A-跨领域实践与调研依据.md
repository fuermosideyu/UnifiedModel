# 附录 A 跨领域实践与调研依据

[指南首页](README.md) · [正文：业务知识库设计](03-语言测试组业务知识库设计.md) · [附录 B：模板与验收](附录B-建设模板与验收清单.md)

版本：0.3（评审草案）　公开资料核对日期：2026-11-27

## 1. 调研结论

可以借鉴的共同做法是：围绕真实任务积累知识，把内容加工和查询使用连起来，为来源、加工和发布保留清晰身份，用使用反馈推动修订。

以下区分公开实践、采用方式和适用边界。产品资料说明其设计，接入效果仍需用实际业务问题验证。

## 2. 腾讯：WeKnora 的知识管理与 Agent 集成

**官方资料支持的内容。** 腾讯 WeKnora README 将 RAG、Agent 和 Wiki 建立在同一知识库基础上，描述了文档解析、检索与引用、知识组织、工具接入及工作空间权限等能力。[R1]

**本指南的采用方式。** 将知识模型、生产维护和消费服务放入统一知识工程规划；避免按工具各建一份正文；让知识通过检索、正文读取和 Agent 接入进入真实任务。产品选型仍需检查来源格式、版本、访问策略和维护成本。

**适用边界。** 本次核对的是开源工程资料，没有取得腾讯内部通信测试团队的生产数据、独立性能评测或投入收益报告。因此不写“腾讯实践已证明某项收益”，也不承诺替换现有 Veda 或知识平台。

## 3. 服务支持：KCS 将知识维护放进解决问题的过程

**官方资料支持的内容。** KCS 的公开实践强调在工作过程中复用已有知识、改进已有知识、捕获缺失知识，并通过使用积累组织经验。[R8]

**本指南的采用方式。** 工单加工先比对存量；业务人员使用知识时可以提交修订反馈；知识数量不是唯一产出；高频未解决问题和重复出现的知识缺口进入建设优先级。

**适用边界。** 新增、更新、补链、零页面是本方案的处理动作，不是声称 KCS 规定了相同接口。通信测试的技术判断仍需领域证据，不把服务支持方法直接当成根因判断规则。

## 4. 数据工程：区分原始、加工和可消费产物

**官方资料支持的内容。** Databricks Medallion 模式区分原始、经校验及面向业务的数据层，强调在处理中逐步改善结构与质量。[R5]

**本指南的采用方式。** 区分来源材料、候选内容、正式知识及派生索引；记录每步输入和输出，支持局部重做和故障定位。内容版本与索引版本分别管理。

**适用边界。** 数据表的事务和质量机制不能直接保证 LLM 生成内容正确。知识必须另做语义、证据和业务审核；也不强制所有来源经过统一三层存储。

## 5. 文档图检索：Microsoft GraphRAG

**官方资料支持的内容。** 默认数据流从文档构造 TextUnit，抽取实体和关系，处理图结构、社区及报告，并按需要生成 embedding；文本单元用于保留到原文的追溯。[R4]

**本指南的采用方式。** 抽取事实与跨来源综合分别检查，保存关系到具体来源的映射；对全局主题或跨文档问题，在问题集上比较图增强方法的收益。

**适用边界。** 自动抽取、名称合并和社区报告不直接成为通信测试的正式业务关系。是否使用 GraphRAG，需要同时评估构建成本、更新复杂度和证据可解释性。

## 6. 团队协作：Multica

**官方资料支持的内容。** Agent 保存职责与执行配置，runtime 承载实际执行，run 记录一次工作；工作流可以定义不同阶段的处理者和交接，运行结束与任务状态更新分开。[R3a、R3b]

**本指南的采用方式。** 按业务确认统一依托 AgentSpace Workflow，借鉴上述角色和交接区分，组织生产、审核、上库与通知；MR 意见、来源变化和消费反馈进入更新 Workflow。Multica 保留为参考，不替代指定平台。

**适用边界。** 这不证明已经具备来源准入、领域 Schema、知识审核、幂等发布或多目标一致性。上述能力需要配置、适配及故障演练；本次没有操作任何 Multica 实例。

## 7. LLM Wiki 工程与语义规范

**LLM Wiki 工程。** 固定源码基线中的 README、MCP 工具和搜索实现可支持本指南对“Wiki 维护方式”与“具体检索工程”的区分，以及搜索后回读正文的接入步骤。[R2、R2a、R2b] 实际部署需登记版本，不能把其他本地快照或更新后的分支直接视为同一行为。

**知识组织。** SKOS 区分概念、标签、分类和语义关系，可用于梳理主题、别名和目录分类。[R6] 本指南借鉴这种区分，不要求业务组部署 RDF 或 OWL。

**溯源。** PROV 将来源实体、加工活动及责任主体分别表达，为记录派生关系提供语义参考。[R7] 本指南采用来源、处理与责任可追溯的原则，不强制把每次加工都建成图节点。

## 8. 面向本项目的采用清单

| 采用项 | 对应实施动作 | 在哪里落地 |
|---|---|---|
| 以实际问题驱动建设 | 范围、知识设计和预期证据 | 01、03、04、附录 B |
| 内容与访问保持一致 | 正文保留唯一维护位置，导航与服务同步版本和入口 | 01、02、03 |
| 持续综合与增量维护 | 比对存量、MR 意见监听、修订与发布 | 02、03 |
| 检索和关系分工 | 按读取、定位与关系问题选择路径 | 02、04 |
| 来源与加工可追溯 | 来源快照、证据位置、处理版本和审核记录 | 02、03、附录 B |
| 人和 Agent 明确交接 | AgentSpace Workflow、批准版本和失败恢复 | 02 |
| 使用反馈进入生产 | 更新 Workflow 与原问题回验 | 02、03 |

以上为本次综合设计，不是任何一家产品提供的完整端到端能力清单。没有可靠公开证据的部署规模、收益比例和项目完成度不纳入方案。

## 9. 官方公开资料索引

所有 R 类资料均于 2026-11-27 直接读取核对。GitHub 资料通过官方 Contents API 取得，动态文档记录核对日期；固定源码链接用于限定接口与行为讨论的版本。

| 编号 | 一手资料 | 支持范围与版本边界 |
|---|---|---|
| R1 | [Tencent/WeKnora README](https://github.com/Tencent/WeKnora/blob/main/README.md) | 企业知识工程能力组合；本次 README blob SHA 为 `53186d3465ae1fc02064771494520fc003d5239e`，未将 main 视为冻结发布版 |
| R2 | [nashsu/llm_wiki README_CN](https://github.com/nashsu/llm_wiki/blob/e08cfce65aad8b76b13546a081c1a8d4422b70c3/README_CN.md) | 固定提交下的工程定位与文档组织方式 |
| R2a | [llm_wiki MCP 工具实现](https://github.com/nashsu/llm_wiki/blob/e08cfce65aad8b76b13546a081c1a8d4422b70c3/mcp-server/src/index.ts) | 工具名、参数与读取截断行为；本次为静态核对 |
| R2b | [llm_wiki 搜索核心](https://github.com/nashsu/llm_wiki/blob/e08cfce65aad8b76b13546a081c1a8d4422b70c3/src-tauri/src/commands/search.rs) | 关键词、可选向量、排名融合及页面关联扩展；未测试实际召回效果 |
| R3a | [Multica Agents](https://multica.ai/docs/agents) | Agent、runtime、run 的职责及角色配置 |
| R3b | [Multica Workflows](https://multica.ai/docs/workflows) | 状态处理者、阶段交接、返工和阻塞；实际平台配置另行验证 |
| R4 | [Microsoft GraphRAG Indexing Dataflow](https://microsoft.github.io/graphrag/index/default_dataflow/) | 文档、文本单元、实体关系、社区报告和向量化的处理流程 |
| R5 | [Databricks Medallion Architecture](https://docs.databricks.com/aws/en/lakehouse/medallion) | 原始、校验和业务消费数据的层次及处理职责 |
| R6 | [W3C SKOS Primer](https://www.w3.org/TR/skos-primer/) | 概念、标签、分类及语义关系的表达 |
| R7 | [W3C PROV Overview](https://www.w3.org/TR/prov-overview/) | 来源、活动、主体与派生的溯源语义 |
| R8 | [KCS v6 — Why KCS?](https://library.serviceinnovation.org/KCS/KCS_v6/KCS_v6_Practices_Guide/020/010) | 工作中复用、改进、捕获知识及组织学习 |
| R9 | [Mermaid Flowcharts Syntax](https://mermaid.js.org/syntax/flowchart.html) | 横向流向、节点形状与带标签连线的表达依据；用于区分处理、判断、分支和汇合，不证明业务流程已实现 |

正式选型时应重新锁定候选版本、部署条件和授权范围，再用相同问题集比较，不凭本表直接认定产品适配。

## 10. 本地依据与现状边界

| 编号 | 已读取材料 | 使用范围 |
|---|---|---|
| L1 | 仓库 [README](../../README.md)、[架构总览](../../docs/en/architecture/overview.md)、[查询服务](../../docs/en/guides/query-service.md)、[MCP 参考](../../docs/en/reference/mcp.md) | UModel 责任边界和公共读取路径 |
| L2 | [测试知识体系架构方案正式版](../知识工程体系建设汇报/测试知识体系架构方案_正式版.md)、[原完整方案](../知识工程体系建设汇报/测试知识体系架构方案.md)、[知识加工调研与设计](../知识工程体系建设汇报/知识加工展开_调研与设计.md)、[实体关系模型](../通信测试知识实体关系模型.md) | 业务范围、来源、原加工路径、历史状态及对象关系讨论 |
| L3 | 本地 `D:/Work/knowledge-base/balong-knoeledge-wiki/knowledge-base/test-execution/non-problem-experience/schema.md`，本次只读核对，文件声明 `npe-schema v4.0`、日期 2026-09-24 | 当前页面类型、封闭元数据字段、章节及证据表达；外部仓库文件未改动 |
| L4 | 本地 `D:/Work/llm-wiki-toolkit` 的 [README](D:/Work/llm-wiki-toolkit/README.md)、[DESIGN](D:/Work/llm-wiki-toolkit/DESIGN.md)、[普通库 Schema](D:/Work/llm-wiki-toolkit/src/wiki_toolkit/resources/general-schema.md)、[通信测试 Schema](D:/Work/llm-wiki-toolkit/src/wiki_toolkit/resources/schema.md)、[profile](D:/Work/llm-wiki-toolkit/src/wiki_toolkit/resources/profile.json)，以及 `skills/` 下 init／lint／doctor 的 `SKILL.md`，2026-11-27 只读核对 | 普通库与专项模板、类型目录、页面标识、字段、导航索引和检查边界；profile 为 `nashsu-local-0.6.11` v1.0.0，未执行真实应用接入 |

L2 中 2026-11-21 至 2026-11-23 的建设状态属于历史登记。本次未验证 BPCS、Veda、图谱、Multica 的生产连接、权限、索引或流水线运行，不能由文档推定已经打通。

L3 说明本地现行契约与旧规划可能不同。后续实施时，应再次读取实际目标库，避免把本指南中的通用模型和示例字段写入现有封闭 Schema。

L4 的兼容 profile 与 R2 的固定源码提交分别登记，不能仅凭产品名或版本字符串认定二者完全一致。本指南据 L4 修订建库与索引接入规则，未创建实例、重建应用索引或修改工具包。
