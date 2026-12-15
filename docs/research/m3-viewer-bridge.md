# M3 · 在线观察视图

在仓库根执行以下命令。最后一条可追加仓库外的新目录，保存双视口 WebM、对照截图、Agent 实际 PNG 与复合观察 JSON。#44 可录制独立观察、显式跟随、停止和撤权后的回读。

~~~sh
pnpm install --frozen-lockfile
pnpm --filter @open-ai4s/server... --filter @open-ai4s/molecular-viewer... build
node --test packages/core/test/observation.mjs
pnpm --filter @open-ai4s/molecular-viewer test:bridge
~~~

[最小宿主](../../packages/molecular-viewer/test/bridge.mjs)用两份独立的 Viewer 加载原始 1HHO。同一项目内每个视口在 load 的第二个参数绑定自己的 viewerId、projectId 和固定 scene。用户点击跟随时，宿主用 followViewer(source, target, signal) 仅向指定目标同步相机与选区，调用返回的停止函数或中止信号即可断开。宿主在项目变化、断开或撤权时终止跟随，并调用 attach 返回的撤销函数。跟随与截图均无需写入权限。

宿主使用 core.viewer.attach 注册指定观察者的读画面回调。直接嵌入时可将 Viewer 的 capture(signal) 作为回调，跨进程宿主负责传递中止信号或丢弃迟到结果。Core 在请求前后复核当前身份、项目及固定来源，核对画面所属视口、场景、结构、坐标系与对象。相同 viewerId 重新注册会废止前一会话的在途请求与分页关联。浏览器采用 PNG，使用源坐标系和归一化相机，camera.representation 记录三维表示。多份装配复制体需要明确选中一个实例。

~~~ts
const revoke = core.viewer.attach({ projectId, viewerId, actorId, scene, capture: viewer.capture });
try {
  const image = await core.viewer.snapshot({ projectId, viewerId });
  const bundle = await core.observations.bundle({ projectId, viewerId, visual: true, maxBytes: 1048576 });
} finally {
  revoke();
}
~~~

在线请求使用 await。无可用视图时保留同步语义观察，直接截图报告 VIEWER_UNAVAILABLE。图像和元数据共同受 1 MiB 上限约束，复合观察默认 64 KiB。超过预算时缩小视口或在上限内增加预算。宿主须在画面加载后授权，并在场景修订或会话变化时重新绑定。

本轮在本机 Chrome、Mol* 5.14.0 核对 620×500 双视口。两个独立相机和选区均可核对，跟随停止后目标保持原位。HTTP 与进程内均取得实际画面。跨项目迟到、关闭、撤权、错误视口、超预算和更换分页基线均被拒绝或降级。观察前后事件游标和固定引用清单一致。
