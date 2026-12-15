# M2 · A 版只读检查器

仓库根目录运行以下命令。最后一行可追加一个新的绝对输出目录，生成实录、分状态截图和 checks.json，供 #34 对照。

~~~sh
pnpm install --frozen-lockfile
pnpm --filter @open-ai4s/core... --filter @open-ai4s/molecular-viewer... build
pnpm --filter @open-ai4s/molecular-viewer exec playwright install chromium --only-shell
pnpm --filter @open-ai4s/molecular-viewer test:pick
~~~

[测试宿主](../../../packages/molecular-viewer/test/pick.mjs) 在临时工作区用公开 Library 分别导入 1HHO 的装配 1、操作符 1 和 2，并写入一次铁原子距离。宿主通过 Playwright 注入 project 和 readOperation，将读取限定到当前项目的 artifact.get、asset.read 和 selection.resolve。页面使用 Viewer 的公开 ESM。正式服务接线由 #29 验收。

从左栏定位两份 HEM 143，分别核对 43 个位置和各自的结构引用。选择会先由 Core 解析，再从 Mol* 回读完整集合。点击空间填充表示可精确选择单原子。丝带一次拾取多个位置时显示残基。复制内容包含工作区、项目和完整锚点。重载后要重新获得同一项目授权。演示包含同名对象、隐藏、过期、跨项目、撤权和恢复。

2026-12-16 Windows x64 实测原子、残基、链分别命中 1、10、1069 个位置。拖动、键盘旋转及聚焦后用 Core 回读原测量记录，距离仍为 34.72525544902442 Å，事件游标保持 4。1440×860 与 1280×720 检查桌面布局，390×844 折叠和重新打开两侧面板后核对原对象。
