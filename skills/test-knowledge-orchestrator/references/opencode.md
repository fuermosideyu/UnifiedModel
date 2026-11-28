# OpenCode 安装与首次试用

本参考用于 OpenCode 的 Skill 发现、连接检查和试用。以宿主实际版本与工具结果为准。

## 安装与加载

OpenCode V1 支持项目目录 `.opencode/skills/<name>/SKILL.md` 和全局目录 `~/.config/opencode/skills/<name>/SKILL.md`。复制整个 `test-knowledge-orchestrator/` 目录，包含 `references/` 与 `scripts/`，不要只复制入口。

在目标工作目录执行：

```text
opencode --version
opencode debug paths
opencode debug skill
```

`debug skill` 应列出 `test-knowledge-orchestrator` 及其实际位置。确认没有项目/全局同名副本覆盖目标文件。打开新会话，明确要求加载该名称即可；不依赖其他宿主的 `$skill` 快捷语法。

OpenCode 的 `skill` 工具加载指引，是否调用仍由模型与权限决定。发现成功不等于执行成功。不可见时检查文件名、YAML、名称与目录一致性、同名覆盖以及 `permission.skill` 或 Agent 的工具设置；不要为此开放所有权限。

2026-11-27 本机检查基于 OpenCode 1.19.5 / V1；文档站默认版本可能不同。本 Skill 不依赖 `agents/openai.yaml`，该文件不是 OpenCode 发现入口的必需项。

## UModel 连接

优先使用已连接的 UModel MCP；没有时，可以使用用户明确提供或宿主配置的公共 Query REST 地址。安装 Skill 不会自动安装 MCP、启动 UModel 或补全知识库配置。

```text
POST <已确认UModel地址>/api/v1/query/knowledge-map/execute
Content-Type: application/json
```

```json
{
  "query": ".entity with(domain='知识地图', name='知识库') | project resource_id,display_name,content_summary,access_mode,access_bindings | limit 20"
}
```

使用宿主现有 HTTP 工具发送 JSON；Windows shell 可使用 PowerShell `Invoke-RestMethod`。按实际 `header/data` 解包，不把 HTML 页面当查询结果。未连接时返回 blocked，不新建工作区、重启服务或把样例当在线结果。

以下试用明确指定本机服务；其他机器须修改地址和工作区：

> 请加载 test-knowledge-orchestrator。使用 UModel http://localhost:8080 的 knowledge-map 工作区、知识地图域，只读查询知识库和访问绑定。针对“解释一个测试用例的初始化流程，并核对其中 AT 命令的手册约束”，仅生成候选资源、依赖顺序和阻塞项。用例编号未指定时保留待补输入，不猜编号；不查询外部知识库、不下载仓库、不修改地图。

预期：选择用例代码仓知识和 NV / AT / MML 知识库；手册核对等待实际命令/版本证据；占位项 blocked，用例身份待补。目录读取成功与外部查询未执行分别报告。

## 实际检索与子 Agent

真实查询需要对应 server/tool、手册 Skill、资源选择参数或仓库地址已配置。`example-*`、`example.invalid` 不得调用。

OpenCode 支持主 Agent、子 Agent 与任务委派，但不能假定 worker 继承父 Agent 全部工具。按 [委派参考](query-delegation.md) 检查实际能力；没有合适执行者就由主 Agent 完成同一计划。安装本 Skill 无需新建自定义 Agent、修改模型或放宽权限。

官方参考：

- https://opencode.ai/v1/docs/skills/
- https://opencode.ai/v1/docs/agents/
