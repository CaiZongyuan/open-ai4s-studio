# Alpha 1 · A3 改选与关页复验

在仓库根用 Node 24.18、pnpm 11.22 和已登录的 Claude Code 执行。Windows 默认查找 npm 用户安装的 claude.exe，其他位置可以用 AI4S_CLAUDE 指定可执行文件。最后一行使用新的仓库外目录，父目录应已存在。

~~~sh
pnpm install --frozen-lockfile
pnpm --filter @open-ai4s/studio... --filter @open-ai4s/cli... build
pnpm --filter @open-ai4s/studio exec playwright install chromium --only-shell
node apps/studio/handoff/run.mjs ../alpha1-run
~~~

若在发出选区之后遇到宿主问题，保留工作区和 snapshot.json，修复宿主后执行 `node apps/studio/handoff/run.mjs ../alpha1-run --resume`。重试追加独立时段及分母。验收分支应重新运行完整流程。

## #34 录制顺序

1. 第一段 1440×900 WebM 从空项目开始。真实工作台使用 1HHO.cif 装配 1 的操作符 1，保存 HEM 143、标注、画布两次拾取所得的同坐标系测量和场景。复制选区 A 的作用域引用，改选 HEM 147，关闭页面、浏览器与原服务。
2. 重启服务时只授予当前项目读取权限。按 pin.json 核对工作区，运行 sci-artifact selection get。按原始索引独立重建预期集合，对比原始摘要、结构修订、标注目标、测量单位和场景引用。timeline.jsonl 记录三种实际拒绝、时刻和累计毫秒。
3. 第二段 WebM 是全新断网上下文中的独立 Viewer。offline.html 与 viewer.js 共同复现原始字节和 CLI 返回的选区。回显的每个 ID 都必须相同。
4. Claude Code 在独立目录调用 node read.mjs，由 receiver.mjs 顺序调用同一 CLI 的 workspace inspect 和 selection get。仅提供公开 CC0 案例，本机读取参数通过进程环境传给入口。验证要求实际工具调用以及实例、修订、数量、ID 集合与来源 SHA-256 一致。agent.json 只记录已核对的业务结果。对外展示可录终端中的 agent.json 和 timeline.jsonl；发现目录仅供本地运行使用。

## 测量口径

[研究卡 A3](../../../docs/research/README.md) 的自动化技术复验以一次选中至接收方核对为一次尝试。记录选区、改选和接收时点，零手工重选、抄号、转换和补录。初次校准及第一次重试在外部登录检查失败，第二次重试成功，保留 1/3 的技术调试分母。修复后在新工作区执行 1 次完整交接，1 次成功。2026-12-16 Windows x64 本次新运行 62.446 秒包含浏览器初始化和录屏停留。选中至外部确认 54.337 秒。HEM 143 的 43 个位置精确一致。研究人员实测 0 次，人工活跃时长和相对于旧工作流的收益缺测。
