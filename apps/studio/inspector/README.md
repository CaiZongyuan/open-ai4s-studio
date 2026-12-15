# M2 · A 版检查器

## #27 · 提交与取消

完成下方安装及构建后，运行 `pnpm --filter @open-ai4s/molecular-viewer test:edit`，可追加一个绝对证据目录保存 WebM、分状态截图和 edit.json。测试宿主注入 actionPort，接收操作 ID、输入和幂等键，返回 Core 的输出和回执。只读测试继续使用 test:pick。

| 路径 | 输入与实测 |
| --- | --- |
| 真实 Library | 选中实例 1 的 HEM 143，保存 43 个位置和标注。切换到空间填充，进入测量，依次点选同一坐标系的两个原子，提交并按原始坐标独立核对 Å 值。三个列表均在回执确认后回读，点击条目定位固定锚点。事件游标从 4 到 7。 |
| 拒绝夹具 | 分别向选区、标注和测量返回 PERMISSION_DENIED、REVISION_CONFLICT、UNRESOLVED_SELECTION（to.xyz）。输入保留，修改名称后用真实操作重试。 |
| 取消与卸载 | 三个草稿均用 Escape 取消，测量退出恢复原拾取粒度。在测量模式下卸载并核对画布与草稿清理。取消和拒绝均无新增事件。 |

以上实测于 2026-12-16 使用 Windows x64 和 Chromium 完成。#29 负责正式服务联调。

## #26 · 只读拾取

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
