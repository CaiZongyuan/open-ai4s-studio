# M5 · 项目导出

从仓库根执行 `pnpm test:packages` 和 `node --test packages/core/test/export.mjs`。可设置 AI4S_EXPORT_EVIDENCE 为新的外部目录，保留 complete、shared 和 discussion 三份离线样例供 #56 和 #67 核对。

~~~ts
const full = await core.projects.export({ projectId });
const shared = await core.projects.export({ projectId, mode: 'share', refs: [scene, evidence] });
const discussed = await core.projects.export({
  projectId, mode: 'share', refs: [scene, evidence], includeComments: true,
});
~~~

通过通用调用 project.export 1.0.0 可取得相同的 packageId、sha256 与 manifest。Library 可在第二个参数传入 signal 取消。宿主在工作区 exports 下按 packageId 查找已发布目录，传送时将整个目录和清单摘要一起交付。目录名为 manifest.json 的 SHA-256。写入期间工作副本放在 staging，读回校验和最终授权通过后才以目录重命名发布。当前实现在单写入者中先冻结文档和文件字节，导出过程需要相应的内存。

## 目录格式 1

- manifest.json 按[公开格式](../../packages/contracts/src/project.ts)记录来源工作区、项目、模式、选定修订、内容范围、许可、依赖和逐文件摘要。artifacts/ID/修订号.json 保存公开产物外层，assets/SHA256 保存原始字节、规范索引或 MVSJ。项目元数据与来源记录由固定引用关联。
- events/history.json 包括选定的评论、选择快照、历史投递、草稿、候选、审阅决定、操作事件和回执。完整包保留历史目标标识，迁入后仅供历史追溯。分享默认关闭评论和审阅历史。includeComments 附加相关评论及其快照，includeHistory 附加适用的操作历史及采纳决定。分享中始终排除草稿、候选内容和活动投递。宿主连接配置、令牌、数据库和请求幂等键均在导出范围之外。
- 需要项目读取与导出、固定修订读取和逐项 artifact:distribute 授权。归档结构采用 #2 的 CC0-1.0 案例，其他产物使用 project-grant 表示宿主对该次分发的明确授权。附带资产或历史时同时核对资产、评论、投递、草稿、候选和事件的适用权限。缺件、无权、不可分发和取消均在发布前失败。

[独立遍历测试](../../packages/core/test/export.mjs)在同一项目验证了完整包 7 个修订、3 份资产、2 条评论、4 份草稿和 3 种候选状态。两份分享包各 5 个修订，旧场景均指向标注第 1 版。附带评论时另有 2 条评论和 2 个快照。并发写入产生的新修订未改变已冻结包。
