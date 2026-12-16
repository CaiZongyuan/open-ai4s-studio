# Scientific Artifacts · 1.0.0-rc.1

此本地候选使用 Node 24.18、pnpm 11.22、Core 协议 1 和 1.0.0 版领域操作。Skill 与配套包标为 UNLICENSED。公开 1HHO 示例原件按 CC0 分发，作者、出处和修订见 source.json。manifest.json 列出包、协议、版本和 SHA-256，sbom.json 与 THIRD_PARTY_NOTICES.txt 记录依赖和许可证。

## 安装与复验

维护者在仓库根执行 pnpm install --frozen-lockfile，再执行 pnpm --dir integrations/skills/scientific-artifacts run release:candidate D:/evidence/agent-rc，目标使用新的绝对目录。维护者可通过 node tools/release/agent/evidence.mjs CLAUDE_DIR CODEX_DIR 重算脱敏清单，两个目录分别指向 #43 和 #58 已核验的连续录制与回执。

收到发行目录后执行 pnpm run replay。脚本检查全部文件和六个归档的摘要，在临时空目录用本地覆盖项安装 Skill 及配套包。第三方依赖需要可用的 npm 源或 pnpm 缓存。安装后的 Skill 位于 node_modules/@open-ai4s/scientific-artifacts，包含 SKILL.md、adapter.mjs 和 compatibility.json。配套 check.mjs 提供可运行的最小宿主。验证完成后清理临时目录。

宿主按会话分配工作区和发现目录，令当前身份的 hostId、sessionId 与 delivery 目标一致。使用受控的 request.json 提供已安装的 sci-artifact 可执行 JS 路径 cli、workspace、discoveryDir、projectId、deliveryId、hostId、sessionId、scene、viewerId 以及原始对象集合 JSON 的 SHA-256 expected。通过 stdio MCP 运行 node adapter.mjs，或导入包的 invoke(name, args, cwd)。仅开放 observe 和 propose。模型不接收路径、服务凭据或原始图像。

只向已获准的 edit 请求开放提议。权限清单见 compatibility.json。宿主应将 actorId、目标、项目与可引用范围绑定。先用 observe 读取原交接并确认，再用 propose 提交 deliveryId、reply、text。人工决定权限由 Studio 的审阅身份持有。正式操作通过本地 sci-artifact 转发。未获授权的画面不可读。若宿主明确允许仅用语义结果，可在 request.json 设置 allowSemanticOnly 为 true，并检查 missing 原因。

## 兼容范围

| 实测宿主 | 已验入口 | 边界 |
| --- | --- | --- |
| Claude Code 2.1.346，用户配置模型 zhipu/glm-5.3-flash[1m] | 原生 stdio MCP 调用适配器，底层通过 CLI 读取固定集合、确认、回复和提议 | Studio 在外部 Chrome 中运行。原生工作台嵌入待验证 |
| Codex 任务运行时，调度端记录 GPT-6 | 独立 Codex 任务通过本地接收器调用相同适配器和 CLI | 本机 codex-cli 0.177.4 未登录，独立 codex exec 和原生嵌入待验证。首轮控制进程提前结束，改由持续运行的控制端重试成功 |

两份真实会话来自 #43 与 #58 的独立运行。每个宿主各完成两次交接，涉及同一份 CC0 输入、原始修订和 43 个显示位置。接收确认丢失是受控注入。采纳和拒绝由浏览器自动化执行，真人参与人数为零。compatibility.json 保留历史源码提交、证据摘要和操作回执标识。当前 RC 的 report.txt 记录本地协议重放，使用已安装的适配器、Core、CLI 与测试宿主，模型调用次数为零。

## 失败恢复

| 结果 | 恢复方式 |
| --- | --- |
| MISSING_FILE 或 HASH_MISMATCH | 在安装前停止，从同一候选重新提取完整发行目录 |
| WORKSPACE_BUSY 或服务离线 | 由原宿主挂载接口或恢复服务，再通过原项目和 deliveryId 对账 |
| PERMISSION_DENIED | 恢复目标会话的授权并重新发现操作。只读身份不得尝试提交 |
| VIEWER_UNAVAILABLE | 连接获授权的真实视图，或由宿主明确开启语义降级并披露缺项 |
| 原会话删除或请求过期 | 回到 Studio 显式发起新请求。保留原请求和决定历史 |
| 确认丢失 | 接收器按原 deliveryId 检查收件，沿用相同幂等键重试。检测到候选时先回读原回执 |
