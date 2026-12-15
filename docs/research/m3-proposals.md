# M3 · #39 固定草稿与提议

仓库根执行 pnpm test:packages、pnpm --filter @open-ai4s/contracts test 和 node --test packages/core/test/proposals.mjs。#44 可录制三种候选的输入基线、摘要、重启及审阅后的正式修订对照。

## 提交端

使用已确认 edit 请求的原宿主、原会话与接收者身份。授予 artifact:read、comment:read、delivery:read 和 draft:write，提交时还需 draft:submit。Core 将当前身份与投递快照、目标类型、固定修订、到期时间和可引用范围一并核对。新标注的目标和锚点从原始快照取得。

~~~js
const change = { action: 'create', kind: 'annotation', name: 'Note', label: 'A', text: 'Draft' };
const { draft } = core.drafts.create({ projectId, deliveryId, change }, { idempotencyKey: 'create-1' });
const revision = { projectId, draftId: draft.draftId, expectedRevision: draft.revision };
const { draft: edited } = core.drafts.apply({ ...revision, change: { ...change, text: 'Edited' } }, { idempotencyKey: 'apply-1' });
const { candidate } = core.drafts.submit({
  ...revision, expectedRevision: edited.revision, digest: edited.digest,
}, { idempotencyKey: 'submit-1' });
~~~

现有标注修改使用 action 为 update 的 annotation，传入 target 固定修订和 text。现有场景修改使用 update、scene、target 和 display，限定为显示配置。两者均要求编辑授权明确包含该修订。标注还须与原选区锚点一致。候选中的 before、change、baseline、references、snapshotId、validation 和 digest 供核对差异。工作区 v6 追加草稿版本和候选行，已提交版本继续编辑会分配新的草稿 ID。

## 审阅端

原发件人获得 candidate:read 及对引用的读取权后，用 core.deliveries.get({ projectId, deliveryId }).candidates 查看该次交接的候选。Windows x64 上，独立受限身份提交了新标注、标注文字更新和场景显示更新。重启后审阅人读回三份固定差异。篡改摘要、越权目标、旧草稿及只读询问均遭拒绝，正式修订与提交前一致。人工决定由 #40 承接。
