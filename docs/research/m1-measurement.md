# M1 · #15 固定输入的三维距离

在仓库根执行 `pnpm test:packages` 验证仓库外安装，再执行 `node --test packages/core/test/measurement.mjs` 复验以下样例。#24 从末条命令录制距离、固定引用和 FRAME_MISMATCH。完整调用见 [measurement.mjs](../../packages/core/test/measurement.mjs)。

~~~js
const result = core.measurements.create(
  { projectId, name: 'Distance', from: selectionA.ref, to: selectionB.ref },
  { idempotencyKey: 'distance-1' },
);
const doc = core.artifacts.get({ projectId, ref: result.ref });
console.log(doc.sources, doc.payload, doc.provenance);
~~~

两个端点各接受一个固定选区引用或已验证结构的分子锚点。每端去重后必须只包含一个原子，粒度为 atom，项目与源坐标系必须相同。输入修订存入 sources 和 provenance.inputs，解析后的完整锚点保留在 payload。算法 euclidean-3d-v1 按原始 XYZ 的三维欧氏距离计算，单位 angstrom（Å）。软件版本取 Core 包版本。发现与调用均需 artifact:read 和 artifact:write。

| 样例 | 预期与 Windows x64 实测 |
| --- | --- |
| 坐标 (1, 1, 1) 与 (4, 5, 13) | 三轴差为 3、4、12，平方和 169，距离 13 Å，绝对容差 1e-5 Å |
| 1HHO，模型 1、装配 1、操作 1，两个 HEM 的 FE | mmCIF 记录 2240 与 2285，独立 PDB 记录 2242 与 2287。距离 34.72525544902442 Å。按原始坐标保留三位小数的精度，绝对容差 0.001 Å |
| 跨操作 1 与 2 | FRAME_MISMATCH。显示变换不会改变源坐标系 |
| 多原子或整条链；坐标缺失 | 分别返回 AMBIGUOUS_MAPPING 和 UNRESOLVED_SELECTION，附缺项字段 |

独立对照在仓库外用 Gemmi 0.7.5 读取 [1HHO 原始档案](../../examples/fixtures/manifest.json)。两个格式的坐标均为 (40.513, 29.278, 15.451) 与 (9.879, 34.359, −0.092)。可在仓库根运行以下 Python 代码复算。

~~~python
import gemmi

for path in ['examples/fixtures/data/1HHO.cif', 'examples/fixtures/data/1HHO.pdb']:
    model = gemmi.read_structure(path)[0]
    left, right = [atom for chain in model for residue in chain for atom in residue
                   if residue.name == 'HEM' and atom.name == 'FE']
    print(path, left.serial, right.serial, left.pos.dist(right.pos))
~~~

手算和缺坐标样例使用独立的内存索引。真实档案通过公开入口导入、保存、重开和重试。本票验证 Core 的源坐标计算。浏览器内切换视角后的交互复验由 #26、#27 承接。
