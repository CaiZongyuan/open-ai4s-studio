# A 版编辑器嵌入

独立宿主使用自己的 HTTP 或 HTTPS 来源，服务端为编辑器启动单独的 Studio 监听实例。embedOrigin 必须是宿主页的精确 origin。每个实例同时服务一份授权。工作区、项目和场景引用来自当前已授权的 Core。授权有效期最多 15 分钟，access 默认为 read，显式 edit 开启项目编辑。宿主如需评论，可向 Studio 提供已授权的 targets。

~~~js
const studio = await startStudio({ workspace, discoveryDir, embedOrigin, targets });
const grant = await studio.frames.issue({
  workspaceId, projectId, scene, access: 'edit', expiresAt: Date.now() + 300000,
});
~~~

宿主通过自身受控的通信通道向当前页面提供 studio.url 和 grant。将 [host.js](host.js) 随宿主页面加载，调用 mountEditor(container, url, grant, onEvent)。[示例页面](host.html)在独立来源运行。浏览器只向指定目标 origin 发送消息，接收时同时核对窗口、来源、会话和项目。授权随握手传入内存，地址栏仅包含 Studio 来源。

- ready 在固定场景的首个资源加载完成并可拾取后发出。宿主可调用返回对象的 locate(selectionRef) 定位已保存选区。selection.changed 携带完整锚点和事件 ID。
- comment.created 携带评论、目标与回执。revision.committed 携带实际提交的固定引用和 Core 回执。宿主以 receiptId 识别同一请求的重放。
- 切换时服务端签发新授权，浏览器先 dispose() 旧实例，再调用 mountEditor。退出时同时调用 studio.frames.revoke() 和 dispose()。服务端逐次核对授权，页面每秒检查一次有效性。过期或撤权后解除挂载。重新签发有效授权可重连。

## 复验与 #67 录制

~~~sh
pnpm install --frozen-lockfile
pnpm --filter @open-ai4s/studio... build
pnpm --filter @open-ai4s/studio test:iframe
~~~

末行可追加新建的外部目录，保留 WebM、桌面与窄屏截图及 events.json。测试使用本机 Chrome、独立宿主页和两个项目，在真实编辑器中定位选区、添加标注、发送评论、保存场景，并在同一 Core 中核对回执。还包含未列出的宿主来源、格式错误的消息、切换时尚未完成的请求、只读模式、撤权、到期、重连和卸载。当前只覆盖浏览器跨来源嵌入，具体桌面应用需要各自具备 iframe 支持。
