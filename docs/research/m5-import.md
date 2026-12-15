# M5 · 离线导入与副本身份

把[项目目录](m5-export.md)完整复制到目标工作区的 imports/PACKAGE_ID，PACKAGE_ID 使用发送方交付的 manifest.json SHA-256。接收端只接受目录格式 1。资源上限为 10,000 个普通文件、总计 256 MiB。校验文件路径、字节数、摘要、依赖、许可和历史关联后提交。归档结构按原修订和原解析版本重新验证原始字节和索引。来源 URI 保留为元数据。

~~~ts
const input = { packageId, importId: 'transfer-1' };
const copy = await core.projects.import(input);
const info = core.projects.inspect({ projectId: copy.projectId, includeHistory: true });
const other = await core.projects.import({ ...input, newCopy: true }, { idempotencyKey: 'copy-2' });
~~~

通用调用为 project.import 1.0.0，要求 project:import 和 project:create。同一工作区、调用者和 importId 重试相同包复用原回执，变更摘要会报错。省略 importId 时采用 packageId。显式新副本使用独立幂等键。原工作区与项目 ID 见 origin，目标 ID 见 workspaceId 与 projectId。refs 中的固定产物 ID 和修订号在两个项目作用域内逐项对应。

目标工作区从数据库版本 7 迁移到 8，增加项目身份映射和只读历史。按当前授权使用 artifact.get、comment.list 与 result.inspect 读取项目内容。project.inspect 的 includeHistory 选项返回接收时的归档历史，包括原作者、快照、投递、未提交草稿、候选与决定。读取需要对应的目标工作区权限。旧任务和决定留在归档中，需要重新指定接收端并授权才可发起新交接。

## #67 复验

在仓库根执行 pnpm test:packages 和 node --test packages/core/test/import.mjs。默认用 #55 独立进程生成三份样例，设置 AI4S_IMPORT_FIXTURES 可改用已有的 complete、shared、discussion 所在目录。GitHub Actions 的 packed-consumers 任务上传这三份目录，offline-import 任务在第二台 Linux 运行器断网执行导入。测试依次核对项目副本、固定修订、文件和评论历史、重试与新副本、旧投递隔离、损坏包拒绝和旧工作区迁移。
