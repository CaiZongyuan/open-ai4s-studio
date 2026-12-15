# M4 · 已有显示记录与固定对应关系

仓库根执行 `pnpm test:packages` 和 `node --test packages/core/test/mapping.mjs`。#54 可录制[双入口对照](../../packages/core/test/mapping.mjs)中的固定端点、原始记录数、可联动数和缺口。实测使用 1HHO.cif 原始归档与人工显示行，后者仅用于验证编号变化和碰撞处理。

## 导入和回读

sequence.import 和 chemical.import 接受 projectId、name、structure、file、sha256、method、pairs。structure 是当前项目内已验证结构的固定引用。file 为已有 UTF-8 JSON 显示文件，限制 512 KiB，sha256 对原始字节计算。API 接受的字段由 [displayFile](../../packages/contracts/src/schemas.ts) 描述。记录包含 kind、accession、source、version、numbering 和 rows。每行保留源 rowId、显示编号 number、标签 label，可保留 chain、conformer、stereo 与已有二维显示位置 position。序列显示记录可附 features，化学显示记录可附带标签的 edges。

输入的 pairs 逐项声明 rowId 与当前结构索引中的 objectId。导入需要 artifact:read 和 artifact:write，将原始资产、资源修订、映射修订与一份回执原子提交。返回 ref 和 mapping，按顺序对应回执的两个 resultRefs。调用 artifact.get 可读取资源和原始资产摘要，再经 asset.read 取回原件。

~~~ts
const { ref, mapping } = core.sequences.import(input, { idempotencyKey: 'display-1' });
const links = core.mappings.inspect({ projectId: input.projectId, ref: mapping, from: ref, to: input.structure });
const linked = links.rows.filter(row => row.status === 'unique');
~~~

mapping.inspect 将资源修订作为 from，结构修订作为 to。调用者可传入这两个预期端点，任一端 ID 或版本不符返回 REVISION_CONFLICT。已保存的原始 pairs 供追溯。面板只用 rows 中 status 为 unique 的条目自动联动，两端都按原始 ID 定位。缺少对应、目标不存在、源行重复、一行多条声明与反向冲突分别标为 no-pair、unknown-object、duplicate-row、multiple-pairs、reverse-collision。coverage.matched 仅计双向唯一项，total 包括所有原始行。测试中两种资源各 8 行，1 行可联动，移除全部对应后均为 0 行。
