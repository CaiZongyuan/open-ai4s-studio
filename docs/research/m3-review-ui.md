# M3 · 工作台提问与审阅

运行 Node 24、pnpm 和稳定版 Chrome。最后一行可追加新的绝对证据目录，保存 WebM、截图与 checks.json。

~~~sh
pnpm install --frozen-lockfile
pnpm --filter @open-ai4s/studio... build
pnpm --filter @open-ai4s/studio test:review
~~~

实际宿主用 createCore 装载当前身份，持锁实例通过 mountService 暴露接口。startStudio 传入相同的 workspace、discoveryDir 和 targets。每个目标提供 targetHostId、targetSessionId。接收端通过 Core 的 deliveries.connect 注册原会话。工作台只接受宿主指定的目标。人工审阅要求服务身份明确为 human，具备 Core 操作目录公布的授权。只读实例隐藏决定入口。接收、确认、回复和采纳各有独立记录。

在检查器选中尚未保存的对象，点击“询问 Agent”，确认原目标与请求类型。选择允许提议时，默认范围是在原选区上新建标注，也可明确授权特定标注或场景的固定修订。通过评论页检查待投递、取消、接收、确认及回复。点击审阅页或“刷新状态”重新读取提议和权限，核对原始基线、摘要、差异和当前版本。定位操作回到原始引用。采纳或填写理由拒绝后核对回执、决定和未决数。已决定的候选可显式归档。

2026-12-16 Windows x64，Chrome 1440×900。浏览器通过实际服务及工作台执行。独立测试身份 Alice 和 Bob 负责审阅，接收和提议由受限测试适配器执行。测试复用 #40 的 1HHO 固定历史夹具，预置 v2 至 v4，验证当前结构为 v4 时仍可定位 v3，并将新标注固定到 v3。断线、版本过期、他人先裁决、只读及 Agent 身份均单独检查。#43 负责外部真实宿主身份的端到端验收。

#44 录制时可对照 pending、acknowledged、v3-v4、accepted、conflict、rejected、offline、race、read-only 和 agent 截图与原始事件序列。
