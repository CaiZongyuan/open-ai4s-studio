# Open AI4S Studio · M2

在仓库根使用 Node 24.18 和 pnpm 11.22 启动。打开打印的回环 URL。Ctrl+C 结束，Studio 自行启动的服务随之关闭，已存在的服务继续由原宿主管理。

~~~sh
pnpm install --frozen-lockfile
pnpm --filter @open-ai4s/studio... build
pnpm --filter @open-ai4s/studio start
~~~

默认工作区位于当前用户目录的 .open-ai4s/studio。可以在 start 后追加独立工作区绝对路径，也可再追加 --read-only 关闭 Studio 写入入口。服务发现、身份与操作均经 #19 和 #21 处理。客户端访问本地 Studio，Studio 进程通过 SDK 调用 Core，浏览器只读取业务对象和回执。服务离线后使用重新连接恢复。

空项目可导入 #4 的固定样例或点击载入 1HHO 示例。1HHO.cif 载入装配 1 的两个操作符，保持各自的结构身份。其余受支持文件按原始模型显示。点击链、配体、序列位置或画布后，检查器核对选区并显示来源。保存选区和标注复用 #27 的草稿与回执。测量时可选空间填充表示后点击两个同实例的原子。视角对比使用同一份结构和两个独立画布。

选择保存场景新建修订，左栏场景旁的加号可以另存。Core 保留显隐、相机、配色、语义选区和同来源标注测量。场景导出沿用 #28 的装配 1 MVSJ 子集，交换格式采用统一颜色和链 B 标签，Studio 内的分链颜色及当前选区保留在场景修订。原始模型场景只在本地重开。二维配体图、Agent、审阅及未来交互入口随对应票交付。

## #34 重放

~~~sh
pnpm --filter @open-ai4s/studio exec playwright install chromium --only-shell
pnpm --filter @open-ai4s/studio test
~~~

最后一行可追加新的绝对证据目录。2026-12-16 在 Windows x64 和 Chromium 中检查空项目、无效文件、示例导入、显隐、键盘选择、标注、两份场景交替恢复、读回修订、双视角、浏览器断连重连及只读重启。录制分辨率 1440×900，另截取 1280×720 及 390×844 的画布、资源抽屉和检查器。测试工作区和发现目录独立创建并清理。

## #31 搜索与历史

Ctrl+K 打开搜索。输入名称或固定引用 JSON 后按 Enter，查看指定修订、来源和操作记录。可按版本比较标注及场景。标注发生并发冲突后，点击“重新加载差异”核对服务器当前内容和本地草稿，主动提交修改。恢复旧版本需要确认，Core 会生成带恢复来源的新修订。Esc 关闭并返回工具栏。浏览器测试通过另一 SDK 客户端并发写入，保存 history.json、冲突、差异及恢复画面。

## #33 交接入口

1. 指定独立工作区启动 Studio，载入示例，选择链 A，保存命名选区、标注和同一实例两点距离，回到已保存选区后保存场景。
2. 在搜索中打开命名选区，选择“复制产物引用”，得到 workspaceId、projectId 和 ref（id 与 revision）。保存该内容后关闭搜索，改选链 B，关闭页面并重启服务。
3. 接收者先用 sci-artifact workspace inspect 校验原工作区 ID，再将原 projectId、ref.id 与 ref.revision 传给 sci-artifact selection get。接收方必须核对目标项目和固定修订。浏览器测试只验证复制、工作区与项目校验、缺失修订、SDK 读取和冲突恢复。外部 Agent 与独立离线宿主由 #33 实测。
