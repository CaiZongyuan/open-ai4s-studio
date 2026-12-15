# M4 · A 版序列轨道

在仓库根运行以下命令。最后一行可追加新的绝对目录保存 WebM、缺口和反选截图及 events.json。测试使用本机稳定版 Chrome 和独立临时工作区。

~~~sh
pnpm install --frozen-lockfile
pnpm --filter @open-ai4s/studio... build
pnpm --filter @open-ai4s/studio test:sequence
~~~

Studio 按固定修订读取[已有显示记录与对应关系](m4-mapping.md)。轨道的来源、版本、编号、链和标签来自序列记录。对应关系两端的 ID 与修订均须匹配。仅 unique 行可通过对象 ID 定位。缺坐标和歧义行保留原位置，移入指针或聚焦时显示原因。左右方向键、Home 和 End 移动焦点，Enter 选中。结构反选按已核验对象集合高亮并滚动显示，键盘焦点留在原控件。

[最小验证](../../apps/studio/sequence-test.mjs)以 1HHO 归档为输入，测试宿主通过 sequence.import 提交带明确对象 ID 的 287 条显示记录，另插入两条人工缺口和歧义记录。浏览器从 Studio 入口选择 A 链，跳到 B 链末端，再从列表与真实画布反选。测试还延迟一条旧请求，检查它无法覆盖后续结果。重载后复测键盘路径，再切到空项目检查回收。

联动成功后每次发送一个 studio-selection 事件。detail 包含 eventId、origin、viewId、projectId、artifactRef 与 objectIds。外部面板按其所在项目和固定修订消费成功事件。当前三维视口标识为 primary。

2026-12-16 Windows，Chrome，1440×900。计时从 pointerdown 或 keydown 到 Core 解析、Viewer 对象集合回读和 React 更新后发出事件。22 次有效轨道选择的最近秩中位数为 24.7 ms，p95 为 35.6 ms，最大值 43.9 ms。测量边界到界面状态更新，GPU 完成与屏幕显示延迟另计。#54 可录制缺口原因、跨链键盘跳转和画布反选。
