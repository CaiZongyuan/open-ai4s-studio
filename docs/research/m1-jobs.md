# M1 · #18 后台导入与断线补取

在仓库根执行 `pnpm test:packages` 和 `node --test packages/core/test/jobs.mjs`。#24 可录制 [两名调用者的导入与撤销](../../packages/core/test/jobs.mjs)，再录制 [独立进程中断](../../packages/core/test/job-crash.mjs) 后的回执对账。

~~~js
const { uploadId } = core.uploads.stage({ projectId, bytes });
const input = { projectId, uploadId, name: '1AKE', format: 'mmCIF' };
const options = { idempotencyKey: 'archive-1', background: true };
const { jobId } = await core.structures.import(input, options);
const ref = { projectId, jobId };
const { cursor } = core.events.read({ projectId, after: 0 });
console.log(core.jobs.get(ref));
console.log(core.jobs.cancel(ref));
console.log(core.events.read({ projectId, after: cursor }));
~~~

默认调用继续等待原始导入回执。后台调用先拿任务 ID，再由 job.get 读取状态、校验进度和成功时的最终回执。任务由项目授权控制。job.get 需要 job:read，取消还需 job:cancel。补取事件需要 events:read，任务专属事件另需 job:read。按项目保存上次收到的游标，用严格大于该序号的事件更新客户端状态。

通过 operations.invoke 提交后台导入时，顶层回执固定为首次入队回执。任务成功后用 job.get 读取包含结果引用的最终回执。取消操作按项目、调用者和幂等键持久化回执，省略键时按任务 ID 去重。使用相同键取消另一任务会返回 INVALID_INPUT。

工作区迁移到 v3。后台导入的待处理字节暂存在数据库内，分 64 KiB 校验并重新检查权限。提交时，产物、回执、成功事件和任务终态在同一事务中发布。结束时释放暂存字节。处理中断后，工作区重开时将任务恢复到 queued，原调用者以原输入和幂等键重试，再次核实权限后从首块重新校验。重试保留相同任务 ID。

Windows x64 上，1AKE 的 426,810 字节在校验 65,536 字节时可被另一名授权调用者取消。断开前游标为 2，补取时收到序号 3、4 的 running 和 cancelled。重复取消保持同一终态，提交后取消返回成功回执。强制终止后重放两次只产生一个结果。两个调用者使用同一幂等键时各自得到独立回执。

本次复验使用 #4 已支持的静态档案，内存暂存和规范索引仍需容纳完整样本。大型传输和外部 HTTP 客户端的复验由服务票承接。
