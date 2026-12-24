# Stage 2 AIDD 离线样例与独立复核清单

本目录承载 Open AI4S Studio Stage 2（M6 起）的真实公开 AIDD 测试样例、压力负载清单、显式负例集、离线校验脚本与 Python **Gemmi** 独立对照脚本。Stage 1 原有 [examples/fixtures/](../README.md) 保持零改动。

## 快速复验命令

Node 24 运行离线核验（校验 `data/` 与 `negatives/` 文件集合、元数据、字节长度与 SHA-256，全程断网可运行）：

```sh
node examples/fixtures/stage2/verify.mjs
```

联网重取并比对上游原始档案（跳过本地由 CC0 衍生的 `2ZC9.reordered.cif`）：

```sh
node examples/fixtures/stage2/verify.mjs --refetch
```

按需拉取并离线复核真实大中小三档压力负载（存放至仓库外目录，避免向 Git 提交数十 MB 文件）：

```sh
node examples/fixtures/stage2/verify.mjs --fetch-benchmark <benchmark-dir>
node examples/fixtures/stage2/verify.mjs --verify-benchmark <benchmark-dir>
```

独立 Python **Gemmi 0.7.5** 对照（首次联网预热依赖后即可 `--offline` 离线运行）：

```sh
uv run --no-project --with gemmi==0.7.5 python examples/fixtures/stage2/reference.py
uv run --offline --no-project --with gemmi==0.7.5 python examples/fixtures/stage2/reference.py
```

追加 `--benchmark-dir <benchmark-dir>` 可一并核验大中小三档真实压力负载；追加 `--export <new-file.jsonl>` 可导出供下游 Ticket #71 (`structure-v2`) 消费的独立 JSONL 对照文件（文件不可预先存在）：

```sh
uv run --offline --no-project --with gemmi==0.7.5 python examples/fixtures/stage2/reference.py --export <new-file.jsonl>
uv run --offline --no-project --with gemmi==0.7.5 python examples/fixtures/stage2/reference.py --benchmark-dir <benchmark-dir> --export <new-bench-file.jsonl>
```

导出 JSONL 每行为 10 元素数组，字段顺序为：
`[fileName, modelNum, authAsymId, authSeqIdWithInsCode, authCompId, authAtomId, altLoc, x, y, z]`（坐标单位 `Å`）。

## 篡改检测负测

将整个 `examples/fixtures/stage2/` 复制到临时目录后，修改 `data/` 或 `negatives/` 中任意文件的一字节（例如覆盖 `data/2ZC9.cif`），重跑 `node verify.mjs`，预期非零退出并输出 `<filename> SHA-256 mismatch`。

## 样例覆盖、来源与许可说明

逐文件来源 URL、Accession/版本、作者、论文 DOI、下载时间、字节长度与 SHA-256 见 [manifest.json](manifest.json)。论文正文、图表及受版权保护的第三方整合资料均未随包分发。

- **wwPDB / RCSB 档案（`CC0-1.0`）**：依据 [RCSB 使用条款](https://www.rcsb.org/pages/policies) 与 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) 公开分发，可自由再分发与派生（如列重排样本 `2ZC9.reordered.cif`）。
- **AlphaFold DB 档案（`CC-BY-4.0`）**：依据 [AlphaFold DB FAQ](https://alphafold.ebi.ac.uk/faq)、[CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/) 及 mmCIF 原文件内嵌 `_pdbx_data_usage` 许可声明分发，允许学术与商业再分发，须保留署名（Copyright (2021) DeepMind Technologies Limited / EMBL-EBI）并引用 Jumper et al. (2021) *Nature* (`10.1038/s41586-021-03819-2`) 与 Varadi et al. (2024) *NAR* (`10.1093/nar/gkad1011`)。

### 随仓分发核心样例（`tier: "bundled"`，位于 `data/`，合计 ~2.31 MB）

| 类别 | 文件 | Accession / 版本 | 许可 | 规模与覆盖边界 |
| --- | --- | --- | --- | --- |
| 1. 复合物边界 | `2ZC9.cif` | `2ZC9` v1.7 | `CC0-1.0` | 人源 α-凝血酶 + 非血红素小分子抑制剂 `22U`（27 原子）；3 条作者链 `L/H/I`；非平凡编号（`1C/1B/1A`、`16..`、`54..`）；37 个插入码残基；26 条 A/B 替代构象；2,657 原子位置 |
| 1. 复合物 + 多操作装配 | `7VH8.cif` | `7VH8` v3.2 | `CC0-1.0` | SARS-CoV-2 Mpro + 奈玛特韦（Paxlovid，`4WI`，35 原子）；44 条 A/B 替代构象；真实多操作生物装配 `assembly 1`（`oper_expression = "1,2"`，恒等 + 二重对称 `-x,-y+1,z`）；2,800 原子位置 |
| 2. 多模型（mmCIF + PDB） | `1E0L.cif` / `1E0L.pdb` | `1E0L` v1.3 / `REVDAT 3` | `CC0-1.0` | 真实 10 模型 NMR 集合（每模型 597 原子，共 5,970 位置）；mmCIF 与受限 PDB 子集跨格式全模型 100% 坐标一致 |
| 3. 预测结构 + PAE | `AF-P01116-F1-model_v6.cif` / `AF-P01116-F1-predicted_aligned_error_v6.json` | `AF-P01116-F1` v6 | `CC-BY-4.0` | 人源 KRAS（UniProt `P01116`，189 残基，1,517 原子）；无实验 `_refine` 头；`_ma_qa_metric_local` 与 `B_iso_or_equiv` 含完整 pLDDT（45.16–98.94，覆盖全部四档置信度）；配套真实 `189×189` PAE JSON（`max = 31.75`） |
| 5. 列重排合法 mmCIF | `2ZC9.reordered.cif` | `2ZC9` v1.7-reordered | `CC0-1.0` | 由 `2ZC9.cif` 确定性重排全部 21 个 `_atom_site` 列顺序（`Cartn_z/y/x` 与 `auth_*` 前置，`group_PDB`/`id` 后置）；经 Gemmi 与 Mol* 核验与原文件 100% 语义等价 |

### 按需拉取真实压力负载（`tier: "benchmark-fetch"`，不提交至 Git）

取代 Stage 1 人工拼接的四份 `1AON` 压力集，供 Ticket #74 基准套件在固定硬件上按固定哈希离线复跑：

| 档位 | 文件 | Accession / 版本 | 许可 | 大小 | 真实原子位置数与说明 |
| --- | --- | --- | --- | ---: | --- |
| Small | `6VXX.cif` | `6VXX` v2.2 | `CC0-1.0` | 2.44 MiB | 23,694 位置，18 链；SARS-CoV-2 刺突蛋白三聚体 Cryo-EM 结构（含 N-糖基化 `NAG`） |
| Medium | `5GJQ.cif` | `5GJQ` v1.1 | `CC0-1.0` | 10.49 MiB | 98,461 位置，48 链；人源 26S 蛋白酶体-USP14 复合物（含 `ADP`） |
| Large | `6QZP.cif` | `6QZP` v4.0 | `CC0-1.0` | 24.16 MiB | 219,527 位置，81 条多字符链，128 条替代构象；2.9 Å 高分辨人源 80S 核糖体（含抗生素配体 `HMT`/`HYG` 与 `MG`/`ZN`） |

## 显式负例集

### 负例文件（位于 `negatives/`，均为 CC0-1.0 合成测试输入）

| 文件 | 预期错误码 | 破坏特征与验收意图 |
| --- | --- | --- |
| `pdb-hybrid36-serial.pdb` | `UNSUPPORTED_FORMAT` | PDB 第 7–11 列使用 Hybrid-36 序号 `A0000`/`A0001`（>99,999 原子边界），必须显式拒绝并引导改用 mmCIF |
| `pdb-out-of-range-columns.pdb` | `UNSUPPORTED_FORMAT` | PDB 序号 `100000` 溢出第 7–11 列且后续 `ATOM` 行在第 54 列前截断 |
| `pdb-malformed-coords.pdb` | `INVALID_INPUT` | PDB 第 31–54 列坐标含 `NaN`、非数字文本 `ERR` 与空白 Z 坐标（禁止静默补零） |
| `cif-missing-coords.cif` | `INVALID_INPUT` | 语法合法但 `_atom_site` 坐标含 `?`、`.` 与 `NaN`（禁止静默修补坐标） |
| `cif-truncated-syntax.cif` | `INVALID_INPUT` | `_atom_site` 循环行截断且含未闭合单引号 `'CA` |

### 不支持请求用例（记录于 `manifest.json` 的 `negativeRequests`）

覆盖未声明装配（`2ZC9.cif` `assemblyId="99"`）、未声明装配操作（`7VH8.cif` `operatorId="99"`）、对 PDB 请求生物装配（`1E0L.pdb`）、未知模型号（`1E0L.cif` 与 `1E0L.pdb` `modelId="99"`）、晶体对称扩展（`2ZC9.cif` `symmetryExpansion="crystal"`，S2-D02 明确延后/拒绝），以及以 `archive-v1` 读取 Stage 2 样例（跨版本显式拒绝，禁止静默重解释）。

## 已知限制

- 本清单仅包含结构（mmCIF / PDB）与配套 PAE JSON；2D 化合物集（SDF/SMILES）与多序列比对（FASTA/MSA）公开案例将随 M8 相应票据引入并同样纳入许可与哈希清单。
- `--refetch` 依赖上游 RCSB 与 AlphaFold DB 当前在线版本；若上游后续发布新修订导致哈希变更，`--refetch` 会报错提醒，但离线复现以已提交的 `data/` 原件与固定 `manifest.json` 摘要为准。
- `AF-P01116-F1` 的 `CC-BY-4.0` 要求在二次分发、报告或演示中保留署名与论文引用，下游导出逻辑（Ticket #72/#73）须遵循 `manifest.json` 中的许可与归属字段，不得退回仅允许 `CC0-1.0` 的硬编码白名单。
