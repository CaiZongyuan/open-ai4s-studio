# 结构身份索引（`archive-v1` & `structure-v2`）

Node 24 与支持 Web Crypto 的安全浏览器上下文（以及无 DOM Worker/沙箱环境）均可加载同一 ESM 入口 `@open-ai4s/identity`。本包保持双解析版本并存：

- **`structure-v2`**（Stage 2 通用解析，`@open-ai4s/core` `structure.import` 默认启用）：复用 MIT 许可的纯 JS `molstar/lib/mol-io/reader/cif/text/parser.js` 与 `molstar/lib/mol-io/reader/pdb/parser.js`（零 DOM、零 WebGL/UI、零原生 C++/WASM），上层由本包维护确定性对象身份、SHA-256 来源绑定、生物装配实例隔离与 fail-closed 校验。
- **`archive-v1`**（底层 `loadStructure` 缺省版本，保留 Stage 1 历史只读回放）：仅接受 Stage 1 [样例清单](../../examples/fixtures/manifest.json)中 3 份固定字节摘要的档案（`1HHO.cif`、`1HHO.pdb`、`1AKE.cif`），保证既有 `objectId`、`frameId` 与锚点零漂移。

> **默认版本差异说明**：直接调用底层 `loadStructure(bytes, options)` 且省略 `parserVersion` 时默认使用 `ARCHIVE_V1`（维持 Stage 1 库兼容）；经由 `@open-ai4s/core` 的 `structure.import`（含 HTTP Service / SDK / CLI / Studio）导入新结构时默认使用 `STRUCTURE_V2`，打开既有工作区中的 `archive-v1` 结构修订则自动按原版本回放。

## `structure-v2` 支持与拒绝矩阵

| 类别 | 支持范围 | 显式拒绝 / 约束与错误码 |
| --- | --- | --- |
| **mmCIF（主格式）** | 任意合规 wwPDB 实验结构及 AlphaFold / Boltz / Chai 预测结构（不依赖实验 `_refine` 头，不依赖 `auth_*` 可选列）；按 `_atom_site` 真实列名动态解析（重排列顺序如 `2ZC9.reordered.cif` 产生完全一致的语义字段）；保留 `label*` / `auth*`、`insertionCode`、`altLoc`、`group`（`ATOM`/`HETATM`）、`modelNumber`、`atomRecordId`（`_atom_site.id`）与原始 Å `xyz`；非聚合物/水空 `label_seq_id` 记为 `undefined` 并按唯一 `atomRecordId` 定位；提取 `_pdbx_data_usage` 许可元数据 | 缺坐标/非有限数（`?`/`.`/`NaN`/`Infinity`）、截断/未闭合引号、缺失 `_atom_site` 或必填列、同模型重复 `_atom_site.id`、非 UTF-8 二进制输入（含 BinaryCIF）均报 `INVALID_INPUT`；空输入报 `EMPTY_INPUT`；传 PDB 文本配 `format: 'mmCIF'` 报 `FORMAT_MISMATCH`；非 `'mmCIF' \| 'PDB'` 格式（如 `'SDF'`）报 `UNSUPPORTED_FORMAT` |
| **多模型** | 支持任意模型编号（如 NMR 10 模型 `1E0L.cif` / `1E0L.pdb`）；通过显式 `modelId` 切换，缺省为 `'1'`（仅当模型 `'1'` 存在时有效），`metadata.availableModels` 列出全部可用模型 | 请求不存在的模型（或省略 `modelId` 但文件不含模型 `'1'`）报 `UNSUPPORTED_MODEL`（Core 导入层映射为 `INVALID_INPUT`）；PDB 嵌套/未闭合/空/重复 `MODEL` 报 `INVALID_INPUT` |
| **生物装配（仅 mmCIF）** | 解析 `_pdbx_struct_assembly_gen` + `_pdbx_struct_oper_list`（单操作 `"1"`、逗号列表 `"1,2"`、数值区间 `"1-4"`、括号笛卡尔积 `"(1,2)(3,4)"`、同 `assembly_id` 多行合并）；严格按 `asym_id_list`（`label_asym_id`）过滤原子；`instanceId` 固定为 `assembly:<assemblyId>/operator:<operatorId>`；`metadata.availableAssemblies` 与 `metadata.selectedOperator` 暴露标准 4×4 行主序矩阵及 MVS `ASM-*` 实例名；单操作装配可省略 `operatorId` | 未声明装配、零原子装配或仅传 `operatorId` 缺 `assemblyId` 报 `UNSUPPORTED_ASSEMBLY`；多操作装配省略 `operatorId` 报 `AMBIGUOUS_OPERATOR`；未声明操作报 `UNSUPPORTED_OPERATOR`（Core 将 `AMBIGUOUS_OPERATOR` / `UNSUPPORTED_OPERATOR` 归并映射为 `UNSUPPORTED_ASSEMBLY`）；PDB 请求任意装配报 `UNSUPPORTED_ASSEMBLY`；重复 `_pdbx_struct_oper_list.id` 或畸形 `oper_expression` 报 `INVALID_INPUT` |
| **PDB（受限兼容子集）** | 标准固定列（cols 1–54+）`ATOM  `/`HETATM`、插入码（col 27）、替代构象（col 17）、多 `MODEL`/`ENDMDL`；`label*` 字段留空（`undefined`） | Hybrid-36 序号或残基号、>99,999 原子、固定列溢出（cols 6/12/21/27/28–30）或行长 <54 报 `UNSUPPORTED_FORMAT`（引导转 mmCIF）；缺坐标/`NaN`/非数字坐标或同模型重复序号（含前导零等价）报 `INVALID_INPUT`；传 mmCIF 文本配 `format: 'PDB'` 报 `FORMAT_MISMATCH` |
| **延后特性** | — | 晶体对称扩展（`symmetryExpansion` 非 `undefined`/`'none'`）报 `UNSUPPORTED_FEATURE`（Core 映射为 `UNSUPPORTED_FORMAT`）；BinaryCIF（`.bcif`）暂未纳入 |
| **解析版本隔离与查询** | `ARCHIVE_V1 = 'archive-v1'`、`STRUCTURE_V2 = 'structure-v2'`、`SUPPORTED_PARSER_VERSIONS`；`findAtom` 精确定位原子（保留 `altLoc` 不静默合并） | 未知 `parserVersion` 或跨版本调用 `resolve(anchor)` 报 `UNSUPPORTED_VERSION`（绝不静默重解释 `archive-v1` `objectId`）；`findAtom` 命中多条（如未限定 `altLoc`）报 `AMBIGUOUS_OBJECT`，未命中报 `OBJECT_NOT_FOUND` |

## 冻结错误码清单（`IDENTITY_ERROR_CODES`）

共 17 个冻结错误码：

`INVALID_REFERENCE`、`UNSUPPORTED_VERSION`、`UNSUPPORTED_FORMAT`、`UNSUPPORTED_FEATURE`、`EMPTY_INPUT`、`INVALID_INPUT`、`UNSUPPORTED_SOURCE`、`FORMAT_MISMATCH`、`UNSUPPORTED_MODEL`、`UNSUPPORTED_ASSEMBLY`、`AMBIGUOUS_OPERATOR`、`UNSUPPORTED_OPERATOR`、`INVALID_ANCHOR`、`INSTANCE_MISMATCH`、`INVALID_OBJECT_SET`、`OBJECT_NOT_FOUND`、`AMBIGUOUS_OBJECT`。

> **与 Core 公开错误码映射（`packages/core/src/ingest.ts`）**：
> - `FORMAT_MISMATCH` / `UNSUPPORTED_FORMAT` / `UNSUPPORTED_FEATURE` / `UNSUPPORTED_VERSION` / `UNSUPPORTED_SOURCE` → `UNSUPPORTED_FORMAT`
> - `UNSUPPORTED_ASSEMBLY` / `AMBIGUOUS_OPERATOR` / `UNSUPPORTED_OPERATOR` → `UNSUPPORTED_ASSEMBLY`
> - `UNSUPPORTED_MODEL` / `EMPTY_INPUT` / `INVALID_INPUT` 等其余解析错误 → `INVALID_INPUT`
> - 跨版本或失配锚点在 `selection.resolve` 中报 `UNRESOLVED_SELECTION`

## 公开导出

- 值导出：`ARCHIVE_V1`、`STRUCTURE_V2`、`SUPPORTED_PARSER_VERSIONS`、`GRANULARITIES`、`IDENTITY_ERROR_CODES`、`IdentityError`、`loadStructure`、`mapStructureIdentity`、`mapAnchorVersion`。
- 类型导出：`ParserVersion`、`Granularity`、`StructureFormat`、`StructureRef`、`IdentityErrorCode`、`Atom`、`LoadOptions`、`StructureInstance`、`MolecularAnchor`、`AssemblyOperatorInfo`、`AssemblyInfo`、`DataUsageRecord`、`StructureMetadata`、`StructureIndex`、`CrossVersionAtomMapping`、`CrossVersionIdentityMap`、`AnchorVersionPair`、`AnchorVersionMappingResult`。

## `archive-v1` 历史只读兼容与显式跨版本映射

`objectId` 与 `frameId` 的哈希命名空间包含 `parserVersion`、逻辑修订 `structure`、原始字节 `sha256`、`modelId` 与 `instanceId`。同一文件在两个版本下生成的 `objectId` 天然隔离；将旧版本 `MolecularAnchor` 传入新版本 `index.resolve()` 会直接抛出 `IdentityError('UNSUPPORTED_VERSION')`。

需要升级或核对跨版本身份时，必须显式调用 `mapStructureIdentity(sourceIndex, targetIndex)` 或 `mapAnchorVersion(sourceIndex, targetIndex, anchor)`：仅当原始 `sha256`、`modelId`、装配/操作 `instanceId`、单位以及源 `atomRecordId` 均唯一匹配且语义字段与坐标完全一致时才返回映射结果；否则显式报告 `missing` / `ambiguous` / `incompatible` 及原因列表（如 `sha256-mismatch`、`model-mismatch`、`instance-mismatch`、`missing-target-record`、`duplicate-target-record`、`atom-record-mismatch`），绝不静默猜测。

```ts
import { readFile } from 'node:fs/promises';
import {
  ARCHIVE_V1,
  STRUCTURE_V2,
  loadStructure,
  mapAnchorVersion,
  mapStructureIdentity,
} from '@open-ai4s/identity';

const vh8Bytes = await readFile('examples/fixtures/stage2/data/7VH8.cif');
const hhoBytes = await readFile('examples/fixtures/data/1HHO.cif');

// 1. 通用结构加载（structure-v2，含多操作生物装配）
const v2 = await loadStructure(vh8Bytes, {
  structure: { id: '7vh8', revision: 1 },
  format: 'mmCIF',
  parserVersion: STRUCTURE_V2,
  assemblyId: '1',
  operatorId: '2',
});

// 2. 历史工作区按原版本回放（archive-v1）
const v1 = await loadStructure(hhoBytes, {
  structure: { id: 'archive', revision: 1 },
  format: 'mmCIF',
  parserVersion: ARCHIVE_V1,
  assemblyId: '1',
  operatorId: '1',
});
const oldAnchor = v1.anchor([v1.findAtom({ atomRecordId: '2240' }).objectId], 'atom');

// 3. 显式 opt-in 跨版本核对与锚点映射（原锚点不被改写）
const hhoV2 = await loadStructure(hhoBytes, {
  structure: { id: 'archive', revision: 2 },
  format: 'mmCIF',
  parserVersion: STRUCTURE_V2,
  assemblyId: '1',
  operatorId: '1',
});
const table = mapStructureIdentity(v1, hhoV2); // status: 'exact', matched: 2396
const mapped = mapAnchorVersion(v1, hhoV2, oldAnchor);
if (mapped.ok) {
  const atoms = hhoV2.resolve(mapped.anchor);
  console.log(v2.metadata.selectedOperator?.mvsInstanceId, table.status, atoms[0].authCompId);
}
```

## `archive-v1` 历史范围（零回归保留）

| 输入与范围 | 记录与映射 | 限制 |
| --- | --- | --- |
| `1HHO.cif`，模型 1 | 非对称单元 2,396 行；另支持装配 1 的操作 1、2（每操作单独加载） | 缺省装配仅载入非对称单元，装配 1 必须指定操作 `1` 或 `2` |
| `1HHO.pdb`，隐含模型 1 | 非对称单元 2,396 行，固定列序号、作者链、编号、组分和原子名 | 缺少 `label*` 标识，字段留空 |
| `1AKE.cif`，模型 1 | 非对称单元 3,816 行，24 条替代构象，两条作者链各有 `AP5 215` | 仅支持上述 3 份固定摘要，其余按摘要报 `UNSUPPORTED_SOURCE` |

`xyz` 在两个版本中始终保持原始源档案 Å 坐标，`frameId` 隔离实例；显示生物装配时由 Viewer 对源坐标应用 `metadata.selectedOperator.matrix`。

## Node / 浏览器同构打包与已知限制

- **Node 打包（`@open-ai4s/core`）**：`packages/core/dist/ingest.js` 由 esbuild 打包 `@open-ai4s/identity` 与 `molstar@5.14.0`（MIT）纯 JS reader，单文件约 **222.6 KB**，零 DOM、零 WebGL、零原生 C++/WASM，SBOM 由 esbuild metafile 精确生成且不含未打包的 Mol* 传递依赖。
- **浏览器打包（`@open-ai4s/molecular-viewer`）**：直接打入离线浏览器 ESM，在安全上下文中仅依赖标准 `crypto.subtle`（Web Crypto SHA-256），已在无 DOM 沙箱与离线 Chromium 中实测通过。
- **已知限制**：
  1. 晶体对称扩展（`symmetryExpansion`）与 BinaryCIF（`.bcif`）不在 M6 范围内并显式拒绝；
  2. 受限 PDB 子集不支持 >99,999 原子、Hybrid-36、列溢出或生物装配（遇到时报错并引导转 mmCIF）；
  3. 禁止静默修补缺失坐标或合并 `altLoc`；
  4. `mapStructureIdentity` / `mapAnchorVersion` 要求原始字节 `sha256` 一致，因此列重排文件（如 `2ZC9.cif` 与 `2ZC9.reordered.cif`）即使语义等价，跨文件映射仍显式返回 `incompatible`（`sha256-mismatch`），须由上层 `mapping` / `comparison` 产物显式建链。

## Gemmi 0.7.5 独立对照与复验命令

详见 [Stage 2 离线样例清单](../../examples/fixtures/stage2/README.md) 与 [M6 门禁签核报告](../../docs/research/m6-gate-signoff.md)。在仓库根目录执行：

```sh
pnpm install --frozen-lockfile
pnpm --filter @open-ai4s/identity build
node --test packages/identity/test/identity.mjs packages/identity/test/structure-v2.mjs

# Stage 1 历史 Gemmi 0.7.5 对照（8,608 行 × 2 轮重载；--export 目标文件不可预先存在）
uv run --offline --no-project --with gemmi==0.7.5 python examples/fixtures/reference.py --export ../reference-s1.jsonl
node packages/identity/test/compare.mjs ../reference-s1.jsonl

# Stage 2 独立 Gemmi 0.7.5 对照（随仓 21,571 行；向两条命令同时追加 --benchmark-dir <cache> 可一并核验三档真实压力集共 363,253 行）
uv run --offline --no-project --with gemmi==0.7.5 python examples/fixtures/stage2/reference.py --export ../reference-s2.jsonl
node packages/identity/test/compare-stage2.mjs ../reference-s2.jsonl
```
