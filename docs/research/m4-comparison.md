# M4 · 固定档案的显示对照

仓库根执行 `pnpm test:packages`，随后执行 `node --test packages/core/test/comparison.mjs packages/core/test/mapping.mjs`。#54 可录制两个结构摘要、唯一项与缺口计数、方向和参考系。#49 可从比较引用读取适用的显示模式。

~~~ts
const { ref } = core.comparisons.create(input, { idempotencyKey: 'existing-display' });
const view = core.comparisons.inspect({ projectId, ref, from, to });
~~~

- comparison.create 保留来自外部档案的 source、method、version 和两份固定结构引用 from、to。objectIds 指定 from 端的适用范围，pairs 的 rowId 与 objectId 分别对应 from 和 to 的完整对象 ID。[#45 的规则](m4-mapping.md)决定每行是否唯一。coverage 提供 matched、missing、ambiguous 和 total。
- 仅当 mode 为 overlay 时使用 transform。矩阵为行优先的 4×4 显示变换，作用于列向量，方向 from-to，单位 angstrom。fromFrame 与 toFrame 必须分别匹配两份固定资源。外部声明原样保留。Core 核对适用条件，原始 XYZ 始终由源文件与原索引提供。
- 缺项、歧义、未声明变换、未知方向、单位错误、参考系错误或不可逆矩阵将 mode 设为 side-by-side，原因见 reasons。comparison.inspect 可传入当前两端引用，发生变化时返回原版本和 from-changed 或 to-changed，仅允许并列查看。检查阶段不更新记录。

[双入口样例](../../packages/core/test/comparison.mjs)复用 #15 核对的公开 1HHO 两种档案。mmCIF 记录 2240、2285 的明确对照是 PDB 记录 2242、2287。单位矩阵样例覆盖 2/2，空表样例缺失 2/2，反向冲突样例歧义 2/2。独立的人工显示点测试按 1e-5 容差检查行优先矩阵的方向与位置。重开项目后比较两份原件 SHA-256、操作回执和显示记录。
