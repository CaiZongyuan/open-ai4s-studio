# M0 结构身份索引 archive-v1

Node 24 与支持 Web Crypto 的安全浏览器上下文可加载同一 ESM 入口。支持范围按[样例清单](../../examples/fixtures/manifest.json)的原始字节摘要固定。解析版本同时固定索引规则，原文件与逻辑结构修订分别核对。

| 输入与范围 | 记录与映射 | 限制 |
| --- | --- | --- |
| 1HHO.cif，模型 1 | 非对称单元 2,396 行。另支持装配 1 的操作 1、2，每个操作单独加载 | 必须指定操作，缺省装配时仅载入非对称单元 |
| 1HHO.pdb，隐含模型 1 | 非对称单元 2,396 行，固定列序号、作者链、编号、组分和原子名 | 缺少 label 标识，字段留空 |
| 1AKE.cif，模型 1 | 非对称单元 3,816 行，24 条替代构象记录，两条作者链各有 AP5 215 | 同名对象或构象须消歧 |

mmCIF 的 atom_site.id 和 PDB serial 存入 atomRecordId。label 与 auth 的 asym、seq、comp、atom 分列保留。空 label_seq_id、空插入码和空 alt loc 读作 undefined，非聚合物和水由原始记录定位。插入码非空、缺坐标、多模型、其他文件或重排原始字节均超出这批样本，按摘要报 UNSUPPORTED_SOURCE。其他模型或装配请求分别报 UNSUPPORTED_MODEL、UNSUPPORTED_ASSEMBLY。

~~~ts
import { loadStructure } from '@open-ai4s/identity';

const index = await loadStructure(bytes, {
  structure: { id: 'archive', revision: 1 }, format: 'mmCIF',
  assemblyId: '1', operatorId: '1',
});
const atom = index.findAtom({ atomRecordId: '2240' });
const anchor = index.anchor([atom.objectId], 'atom');
const restored = index.resolve(JSON.parse(JSON.stringify(anchor)));
~~~

#5 按模型、操作与原始记录建立映射。xyz 始终是原始 Å 坐标，frameId 隔离实例。显示装配时由 Viewer 对源坐标应用一次档案中的操作，1HHO 操作 1 为恒等，操作 2 为 (y, x, −z)。跨实例测量需要显式坐标变换。调用者传入已选中的完整原子集合，粒度记录选择方式。findAtom 对缺项和多解分别报 OBJECT_NOT_FOUND、AMBIGUOUS_OBJECT。

#9、#10、#13 保存完整锚点、原文件、索引和解析版本。objectId 是固定版本、逻辑修订、摘要、模型与实例作用域内的源记录键，消费方按不透明值使用。旧引用按原版本加载，异实例报 INSTANCE_MISMATCH，未知版本报 UNSUPPORTED_VERSION。

## #08 复验

在仓库根执行。最后两行的路径指向仓库外的受限目录，使用新文件名。首次准备 Gemmi 见[样例说明](../../examples/fixtures/README.md)。

~~~sh
pnpm install --frozen-lockfile
pnpm --filter @open-ai4s/identity build
node --test packages/identity/test/identity.mjs
uv run --offline --no-project --with gemmi==0.7.5 python examples/fixtures/reference.py --export ../reference.jsonl
node packages/identity/test/compare.mjs ../reference.jsonl
~~~

测试打印两个 HEM A 143 FE 的不同 ID，核对冻结锚点和跨实例拒绝。独立对照逐份加载两次，按作者键及源坐标逐项比较，预期六次匹配。
