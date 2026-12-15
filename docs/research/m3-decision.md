# M3 · #40 人工裁决

宿主在 currentIdentity 中提供 actorType 为 human 的已认证用户、actorId 与 can 授权判断。候选提交者、宿主会话身份和未标记为人类的客户端不能裁决。允许查看及决定需要 artifact:read、candidate:read、candidate:review。采纳还需要 artifact:write。Core 逐项核对原始引用、基线与摘要，实际操作目录随当前身份过滤。

~~~js
const input = { projectId, candidateId: candidate.candidateId, digest: candidate.digest };
const { output, receipt } = core.operations.invoke('candidate.accept', input, { idempotencyKey: reviewId });
console.log(output.decision, receipt.resultRefs);
~~~

使用 candidate.reject 时须在 input 中添加 reason。工作区 v7 将决定保存在原候选行中。重放同一调用者、操作、参数和幂等键可读回原决定和回执。独立请求遇到已决定候选时，HTTP 返回 409、CANDIDATE_ALREADY_DECIDED 和原决定。版本冲突返回 REVISION_CONFLICT 与当前修订。恢复正式内容追加历史版本，原决定保留。

## #44 演示与复验

在仓库根运行 pnpm test:packages 和 node --test packages/core/test/decision.mjs。Windows x64 上，两种提交顺序各产生一个新事件。编辑标注第 3 版后，追加评论仍可采纳到第 4 版。另一份基于第 3 版的提议遇到冲突并保持待审。恢复到第 5 版后原决定仍指向第 4 版。注入事件写入失败时，采纳事务整体回滚，另一名授权用户随后成功拒绝。

结构导入器仅生成首版。历史结构场景使用独立测试工作区，在 SQLite 中预置第 2 至第 4 版，原件使用 1HHO 并按每个固定版本运行 archive-v1 解析器。候选提交时采用第 3 版，采纳时已存在第 4 版。新建的首版标注仍引用原第 3 版。标注自身第 1 至第 5 版均由公开操作生成。
