# M3 · Claude Code 交接实录

使用 Node 24、pnpm 11.22、Chrome、已登录的 Claude Code 与可用的用户模型配置。Windows 默认从 npm 全局安装目录启动 claude.exe。其他安装位置可用 AI4S_CLAUDE 指定。以下命令会真实调用当前模型，使用新的本地工作区和已核对摘要的 CC0 档案 1HHO。

~~~sh
pnpm install --frozen-lockfile
pnpm --filter @open-ai4s/cli... --filter @open-ai4s/studio... build
pnpm --filter @open-ai4s/studio test:alpha2 D:/evidence/alpha2-run
~~~

输出目录需新建。默认浏览器自动化以 review-automation 的审阅身份执行两次独立请求，依次采纳与有理由拒绝，参与人数为零。现场复验可在最后一行追加 --manual，脚本在可见窗口中等待审阅者分别做决定，每次最长 10 分钟。手动决定内容由现场审阅者选择。

## 工具边界

[轻量 Skill](../../integrations/skills/scientific-artifacts/SKILL.md) 作为 Claude Code 的系统指令加载。宿主使用独立临时目录、真实会话 ID 和本机用户设置，禁用内置工具和会话持久化。控制器只提供 observe 与 propose 两个本地 MCP 工具。所有领域调用均由 [适配器](../../integrations/skills/scientific-artifacts/adapter.mjs) 通过 sci-artifact 的标准输入执行。模型得到公开样例的选择摘要、计数、来源修订、状态和交接标识。截图在本机核对。

A 版界面显示投递目标。发送时冻结 HEM 143 的 43 个位置，改选 HEM 147 后离开 Studio 页面并关闭服务和 Core。重开后原会话重新连接，独立观察窗口在 B 保持原位时旋转 A。第一轮在收件后注入一次确认丢失，按原投递 ID 对账。撤权检查独立执行。外部模型读取投递、确认、核对锚点和视觉快照，产生回复与新标注提议。正式写入和裁决权限由原宿主另行控制。回到 Studio 查看差异和决定并显式归档。

## #44 复核

studio.webm 为连续 Studio 和独立视角实录，claude.webm 为同步的 Claude Code 工具调用与本地回执监视窗。timeline.jsonl 记载主机版本、实际模型、会话、工具名、时间和操作回执。proof.json 包含项目、运行模式、权限清单、交接、事件、候选和决定。监视窗使用真实进程的 stream-json 与 CLI 返回值生成。文件中省略连接令牌、完整宿主环境和模型内部过程。两次处理使用同一宿主，兼容范围按当次实测版本记录。
