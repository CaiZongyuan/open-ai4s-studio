# M5 · 两种真实宿主的交接复验

两条路径共享 [科学产物 Skill](../../integrations/skills/scientific-artifacts/SKILL.md)、[CLI 适配器](../../integrations/skills/scientific-artifacts/adapter.mjs) 和 [Studio 任务](../../apps/studio/alpha2/run.mjs)。单轮从 1HHO.cif 固定版本选择 HEM 143 的 43 个显示位置，送出后改选 HEM 147 并离开页面。宿主恢复、确认和核对 A 后，回复并提交一份显示标注。每个宿主独立建立项目、工作区和服务发现目录，依次完成两轮。

首次连接前的取消、接收确认丢失和撤权是受控检查。每轮只开放 observe 与 propose，按相同顺序通过 sci-artifact 执行目录发现、投递读取、会话确认、选区核验、复合观察、回复、创建草稿及提交。复合观察预算为 1 MiB。图片在本机核对，接收会话只得到输入摘要、修订、对象计数、标识和显示状态。每段模型文字最多 300 个字符。默认由浏览器自动化分别采纳与拒绝，真人参与人数为零。追加 --manual 可改为现场审阅。

## Claude Code

按 [Claude Code 交接说明](m3-claude.md) 使用已登录的宿主。首次实测为 Claude Code 2.1.346 和服务返回的 zhipu/glm-5.3-flash[1m]。宿主原生 MCP 会话调用受限适配器，Studio 通过外部 Chrome 展示。适配器由现有安装和用户配置运行。未验证 Claude Code 内嵌工作台。

## Codex 运行时

使用独立的已连接 Codex 任务上下文。此次模型为 GPT-6，由调度端记录。安装的 codex-cli 0.177.4 显示未登录，独立 codex exec 调用仍待验证。实际参与者是另一独立 Codex 运行时任务，使用本地命令行工具，外部 Chrome 展示 Studio。未验证 Codex 原生嵌入。第一次接收进程在原任务退出后停止，保留 codex1 记录。由持续运行的控制端重新启动，codex2 完成两次交接。

控制端在仓库根运行以下命令。请提供新目录，保持进程运行。控制端打印接收会话 ID 后，等待独立会话调用，每步超时 12 分钟。

~~~sh
pnpm install --frozen-lockfile
pnpm --filter @open-ai4s/cli... --filter @open-ai4s/studio... build
node apps/studio/alpha2/run.mjs D:/evidence/codex --codex-receiver --receiver-model=GPT-6
~~~

独立 Codex 会话读取同一 Skill，并依次执行以下命令。每次按当轮输出填写交接 ID、独立回复和标注，包含当轮的来源修订与对象计数。接收目录仅承载本轮请求及回执，使用受控的本机目录。后续运行按实际模型填写 --receiver-model。

~~~sh
node apps/studio/alpha2/receiver.mjs D:/evidence/codex observe 1
node apps/studio/alpha2/receiver.mjs D:/evidence/codex propose 1 DELIVERY_ID_1 "REPLY_1" "ANNOTATION_1"
node apps/studio/alpha2/receiver.mjs D:/evidence/codex observe 2
node apps/studio/alpha2/receiver.mjs D:/evidence/codex propose 2 DELIVERY_ID_2 "REPLY_2" "ANNOTATION_2"
~~~

## #67 证据核对

执行 node apps/studio/alpha2/compare.mjs D:/evidence/claude D:/evidence/codex。脚本检查独立会话、同一任务范围、工具调用、候选与决定、撤权和档案，再输出两份宿主对照数据。proof.json 包含审阅身份、授权列表、交接、快照与操作回执，timeline.jsonl 包含时间、实际工具流和模型来源。studio.webm 为外部浏览器，claude.webm 或 codex.webm 为实时操作监视窗。跨窗口合成片使用两份连续原始视频。此次 Claude 路径复用 #43 已验收录像，Codex 路径运行在 #58 工作树。两次实测提交和时间独立记录。
