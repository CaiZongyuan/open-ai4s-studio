# M3 · #35 无浏览器的复合观察

调用者需要 project:read 和 artifact:read。通过 Library 的 observations.bundle 或 HTTP 的 POST /v1/operations/observation.bundle 读取同一操作，版本 1.0.0。refs 是项目内固定引用，省略时在首次请求冻结当前已发布的产物修订。空数组可单独请求视觉状态。

~~~js
const first = core.observations.bundle({
  projectId, refs: [structure, selection, annotation, measurement],
  pageSize: 2, visual: true, maxBytes: 65536,
});
if (first.nextCursor) {
  const second = core.observations.bundle({ projectId, cursor: first.nextCursor });
  console.log(first.observationId, second.items, second.warnings);
}
~~~

每项带操作 ID、版本、状态和 evidence 引用。成功项包含固定产物和来源。失败项提供 code、reason。受限项省略引用和内容。宿主可在 can(permission, projectId, ref) 中对观察项进一步收窄授权。翻页重新鉴权。游标只适用于原 Core 实例、项目和身份。每实例最多保留 128 个续读游标，关闭后释放。失效后重新发起观察。

每次观察最多 4096 项产物，单页默认 20 项，最多 50 项。maxBytes 计入输出 JSON 的 UTF-8 字节，默认 64 KiB，上限 1 MiB。HTTP 传输头和单独的操作回执在此预算之外。若完整项无法装入空页，会给出 LIMIT_EXCEEDED，可用对应引用及更大的预算重试。若连页头也无法放下，调用返回 LIMIT_EXCEEDED。下一页允许调整 pageSize、maxBytes 和 maxPixels。

画面另需 viewer:snapshot。无在线视图时，复合观察保留结构、选区、标注和测量，视觉项返回 VIEWER_UNAVAILABLE。直接调用 viewer.snapshot 时返回相同错误，HTTP 状态为 503。maxPixels 设为 0 时视觉项返回 LIMIT_EXCEEDED。#36 负责在线视图及捕获授权。

## #44 复验

在仓库根执行 pnpm test:packages、pnpm --filter @open-ai4s/contracts test 和 node --test packages/core/test/observation.mjs。仓库外独立服务与挂载宿主均在首批读取后更新标注，翻页仍返回第一版。无界面复验检查受限引用、跨用户游标、UTF-8 预算和前后的项目修订、事件游标。
