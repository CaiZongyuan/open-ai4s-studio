# M1 · 工作区存储与恢复

在仓库根使用 Node 24.18 和 pnpm 11.22，以下命令重放 #10，并输出 #24 可核对的固定引用、原始文件与索引摘要、事件序号和回执。

~~~sh
pnpm install --frozen-lockfile
pnpm test:packages
node --test packages/core/test/store.mjs
~~~

本地受信任宿主用 `createCore({ workspace, currentIdentity })` 取得唯一写入权，再通过 `core.store` 创建项目、提交导入和读取固定修订。关闭时先关闭项目库，再释放写入权。#10 调用者升级时添加 currentIdentity 回调，已有写入上下文的 actorId 与当前身份一致。#13 负责在提交前解析结构和校验领域映射。示例调用见 [store.mjs](../../packages/core/test/store.mjs) 和 [sample.mjs](../../packages/core/test/sample.mjs)。

## #11 宿主授权与接管

宿主按当前调用返回已验证的身份和同步权限判断。每次操作重新核对权限。未提供身份时只开放工作区的打开与关闭。以下读者只能读取 alpha 的项目信息与事件。

~~~js
import { createCore } from '@open-ai4s/core';

const core = await createCore({
  workspace: './workspace',
  currentIdentity: () => ({
    actorId: 'reader',
    can: (permission, projectId) => projectId === 'alpha' && ['project:read', 'events:read'].includes(permission),
  }),
});
try {
  console.log(core.projects.inspect({ projectId: 'alpha' }));
  console.log(core.events.read({ projectId: 'alpha', after: 0 }));
} finally {
  await core.close();
}
~~~

执行 `node --test packages/core/test/library.mjs` 重放竞争与撤权。Windows x64 上两个进程同时从目录和别名打开，一个取得写入权并提交，另一个收到 WORKSPACE_BUSY。强制结束后再次打开，重试拿到相同回执，下一次提交的事件游标由 2 递增至 3。独立安装测试中两次打开均未监听端口，host 读到 demo 游标 1，guest 无权读取其项目或事件。

## #10 导入与中断

原始文件和已解析索引各自携带长度、媒体类型和 SHA-256。写入时先核对摘要和字节长度，再在同一文件系统中从 staging 原子移入 assets。两个项目可指向同一份字节，修订和资产引用各自受项目约束。一次事务发布修订、资产引用、事件和回执。重开时在持锁状态回收超过 24 小时的临时文件及无引用资产。

| 子进程停止位置 | 重开后的预期与 Windows x64 实测 |
| --- | --- |
| 首次重命名前 | 只读到旧导入，保留期过后回收暂存文件 |
| 文件就位后、SQLite 提交前 | 只读到旧导入，保留期过后回收两份孤立资产 |
| SQLite 提交后、调用返回前 | 新旧导入都可读，重试返回相同回执和事件序号 |

测试使用 1HHO 和 1AKE 的真实档案与 archive-v1 索引。子进程在指定位置强制终止，父进程清空缓存后用 Core 重新打开并逐字节核对，再将文件时间回拨以复验保留期。此处覆盖进程中断，整机断电和网络文件系统待测。

## #12 发现和调用

Core 首次打开 v1 工作区时，在持锁事务中为工作区分配随机 ID 并升级到 v2。授权由宿主的 currentIdentity 回调提供。管理员可通过以下调用创建项目并检查持久化回执。操作版本默认 1.0.0。

~~~js
const options = { version: '1.0.0', idempotencyKey: 'demo-create-1' };
const input = { name: 'Demo' };
const { output, receipt } = core.operations.invoke('project.create', input, options);
const { projectId } = output;
console.log(receipt, core.projects.create(input, options));
console.log(core.operations.list({ projectId }));
console.log(core.operations.describe({ projectId, id: 'project.inspect', version: options.version }));
console.log(core.operations.call('project.inspect', { projectId }), core.projects.inspect({ projectId }));
~~~

call 返回契约输出，invoke 同时提供回执。项目创建以工作区 ID、调用者和幂等键确定项目 ID。使用相同身份和参数重试会读回原项目和回执。操作目录仅包含当前已绑定且授权的定义。项目读者需要 operation:read 和 project:read 发现项目操作，事件读取另需 events:read。撤权后旧描述失效。

在独立安装测试之后执行 `node --test packages/core/test/registry.mjs`。#24 可录制管理员与读者的目录差异、撤权后的重试拒绝、测试处理器绑定和 v1 工作区迁移。测试通过内部注册入口为 job.get 临时绑定处理器，正式任务管理由 #18 负责。

## #13 静态档案导入

仓库外的 [Library 消费端](../../tools/tests/packages/library.mjs) 使用 1HHO 原始字节。宿主需要为当前项目授予 structure:import、artifact:read 和 asset:read。暂存引用绑定工作区、项目、调用者和内容。未提交字节保留在当前实例内存中，关闭后重新暂存。提交后的重试可用原 uploadId 和幂等键直接取回原回执。

~~~js
const { uploadId } = core.uploads.stage({ projectId, bytes });
const { receipt } = await core.operations.invoke('structure.import', {
  projectId, uploadId, name: '1HHO', format: 'mmCIF',
}, { idempotencyKey: 'archive' });
const ref = receipt.resultRefs[0];
const artifact = core.artifacts.get({ projectId, ref });
const original = core.assets.read({ projectId, assetId: artifact.assets[0].assetId });
const index = core.assets.read({ projectId, assetId: artifact.assets[1].assetId });
~~~

支持范围按 [archive-v1](../../packages/identity/README.md) 固定。Core 构建用 esbuild 编入私有解析器。当前小档案导入在返回时完成，jobId 取提交回执的 ID。#10 低层测试数据通过 store.readArtifact 回读。带完整来源的结构经 artifact.list 和 artifact.get 发布。

在独立安装测试后执行 `node --test packages/core/test/ingest.mjs`。复核端可将 AI4S_REFERENCE_FILE 指向 [Gemmi 导出的独立 JSONL](../../examples/fixtures/README.md)。Windows x64 上 1HHO 两种格式各 2,396 条、1AKE 3,816 条均逐项匹配。#24 可拍摄固定引用、来源、两种操作实例和损坏文件被拒绝后的项目状态。
