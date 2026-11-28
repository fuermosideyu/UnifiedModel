# 工具查找、安装与连接

当选定资源的配置完整、但宿主缺少对应 MCP/Skill 时使用。优先读取该工具自己的安装说明；资料不足时，再按工作区统一平台查找。安装信息、平台与提示词从当前 Runbook 读取，本文件规定消费步骤，避免宿主 Skill 固化过期地址。

## 读取统一指引

通过 [UModel 发现流程](umodel-discovery.md) 取得目标 RunbookSet。Toolkit 的 `properties.setup_guide_ref`、Skill 的 `metadata.setup_guide_ref` 引用同一集合内的 `workspace-tool-setup`。该条目的 `metadata.role=workspace_setup_guide`、`delivery=inline_instructions`，正文在 `files[name=SKILL.md].content`。

直接读取正文和 metadata 即可，不需要先安装这个指引，也不调用 `umodel-skill-runner`。它不是可绑定到知识库的检索能力，绑定解析器会拒绝这种误用。编排入口仍在宿主，仓库访问仍是其内部分支。

平台入口统一维护在指引的 `platform_name`、`platform_url`、`platform_status`、`installation_prompt`。当前为 xx平台、example.invalid 与占位提示词；不得联网或从工具名猜 npm/pip 包。替换为已核验信息后才允许使用。

## 接入分支

MCP Toolkit 的 `configs.installation` 保存 `status`、`mode`、`instructions`、可选 `documentation_url`；本地包还需 `package_url` 和固定 `version`。远程模式为 `register_remote`，本地模式为 `install_package`。MCP 的安装按 server/Toolkit 共享，不在每个 tool 方法上重复。

资源 Skill 使用原生 `skill_url` 保存包地址，`metadata.installation_status`、`installation_mode=install_skill`、`installation_version`、`installation_documentation_url`、`installation_instructions` 保存安装说明。兼容性与依赖可写在原生 `compatibility` 和说明中。其实现仍在外部包或宿主中，不要求把资源 Skill 实现复制到 UModel。

解析器分别返回资源配置 `status`、`installation.status`、`setup_guide.platform_status`。已安装工具不依赖安装资料完整；缺工具时优先使用 `installation.status=ready` 的专用信息，否则只能按有效统一平台指引查找、核验补齐，不能把安装状态不全等同于知识查询无命中。

| 条件 | 动作 | 验证 |
|---|---|---|
| 宿主已有能力 | 核对真实名称、连接身份、版本及权限，复用 | Skill 可加载；MCP 有所需工具与即时 schema |
| 远程 MCP 缺失 | 按工具专用说明及 `configs.connection` 的 `transport=streamable_http|sse`、完整 `url` 在宿主注册/连接 | 检查端点身份与认证，重新列工具并核对目标 tool |
| 本地 stdio MCP 缺失 | 从 `configs.installation` 取得可信包地址、固定版本和步骤，按说明安装，再使用 `connection.command`、`args`、可选 `env_refs` 启动 | 进程握手成功，实际提供目标 tool；不能把启动命令当 shell 文本盲目拼接 |
| Skill 缺失 | 优先按真实 `skill_url`、固定版本与专用安装说明安装完整包；不足时通过统一平台查找精确名称、发布者及宿主兼容性 | 重新发现路径与名称，加载正文和所需脚本/参考文件；排除同名遮蔽 |

远程端点、安装包地址与文档地址用途不同。远程服务只需宿主连接；不能把 MCP URL 当成 Skill 下载地址，也不能把文档页当成 MCP 端点。`sse` 仅用于已确认的旧服务，不自动猜协议或修改 URL 后缀。

`connection.authentication.method` 为 `none`、`oauth` 或 `host_managed`；后者需要 `credential_ref`，由宿主解析。OAuth 走宿主原生认证。共享模型不保存密码、Token、带凭据 URL、真实 headers 或 env 值。`stdio.env_refs` 仅映射到宿主环境变量名。

这些 `configs` 子字段是本知识地图的消费约定，原生 Toolkit 仅提供开放配置容器；它们不会使 UModel 自动安装或代理外部 MCP。解析器返回配置状态与指引，不执行安装或连接。

## 有界恢复与状态

1. 保留原资源、操作、选择参数和范围。只看计划时列出缺失项就结束，不能安装、注册、认证或访问安装平台。
2. 声明占位、同名连接指向不同端点、工具/能力冲突时，报告 blocked；不覆盖现有连接或放宽资源范围。确实只是宿主缺能力，才进入接入分支。
3. 平台占位只阻断依赖该平台的查找安装。工具自身的连接/安装说明完整时可直接按说明接入，已有能力可复用；两处都不足则 blocked。缺失/损坏的统一指引不能用猜测平台地址替代。按平台获得的补充信息核验后用于本次接入，不擅自回写共享地图或修改原资源范围。
4. 主 Agent 统一接入，每个缺失目标最多一次查找、一次安装/注册和一次重新发现，全部计入全局工具预算。临时错误最多一次重试。无权限、缺配置、认证待用户完成时停止该目标；不循环安装指引或编排 Skill。
5. 按可信平台的实际步骤及宿主权限操作；用户已有授权不重复询问，但不能借指引扩大授权。备份或最小合并配置，保留已有内容；不运行来源不明的远程脚本。
6. 重新发现能力后核对即时契约，必要时按宿主机制重新加载会话。若当前会话仍不能调用，应明确需要重新加载，不能把写配置成功写成接入成功。
7. 将已发现能力交还原计划，执行允许的只读查询。接入失败只阻断依赖步骤，不阻断其他独立来源。

分别记录：`declaration=ready|blocked`、`host_capability=available|missing|blocked`、接入实际动作/结果、最终检索状态。`ready` 不表示已授权、已安装或有查询结果；缺工具应为 blocked，不是 no_match。

OpenCode 的安装位置和重新发现方法见 [OpenCode 接入](opencode.md)。当前包仅提供指引和确定性解析器，没有跨宿主自动安装器；动作由具有相应工具与权限的宿主 Agent 执行。
