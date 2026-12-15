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

原始文件和已解析索引各自携带长度、媒体类型和 SHA-256。写入时先核对摘要和字节长度，再在同一文件系统中从 staging 原子移入 assets。两个项目可指向同一份字节，修订和资产引用各自受项目约束。core.sqlite 的 user_version 为 1。一次事务发布修订、资产引用、事件和回执。重开时在持锁状态回收超过 24 小时的临时文件及无引用资产。

| 子进程停止位置 | 重开后的预期与 Windows x64 实测 |
| --- | --- |
| 首次重命名前 | 只读到旧导入，保留期过后回收暂存文件 |
| 文件就位后、SQLite 提交前 | 只读到旧导入，保留期过后回收两份孤立资产 |
| SQLite 提交后、调用返回前 | 新旧导入都可读，重试返回相同回执和事件序号 |

测试使用 1HHO 和 1AKE 的真实档案与 archive-v1 索引。子进程在指定位置强制终止，父进程清空缓存后用 Core 重新打开并逐字节核对，再将文件时间回拨以复验保留期。此处覆盖进程中断，整机断电和网络文件系统待测。
