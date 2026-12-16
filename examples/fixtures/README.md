# M0 离线样例与独立复核

从已核验的 Git 提交复制整个 `examples/fixtures/` 到空目录。清单与字节的信任起点是该提交。Node 24 运行以下首条命令即可在断网时核对文件集合、长度与 SHA-256。第二条在联网时逐份重取并比较，远端修订变化会报错，保留原件供复现。

```sh
node examples/fixtures/verify.mjs
node examples/fixtures/verify.mjs --refetch
```

在一次性副本将 `data/1AKE.cif` 复制覆盖 `data/1HHO.cif` 后重跑首条命令，预期退出码非零并显示 `1HHO.cif SHA-256 mismatch`。可按此顺序录制 #8。工作流 Offline fixtures 在隔离的 Linux 网络命名空间运行读取与对照，替换只影响临时目录。

## 取材与分发

2026-12-15 按 RCSB 条款核对了三份 wwPDB 原始档案，均可按 CC0 1.0 再分发。原作者、论文 DOI、档案修订、下载时间、逐文件来源与摘要见清单。论文图片、全文和第三方整合数据未随包分发，如需查阅请用清单中的 DOI 访问出版方并核实授权。[RCSB 使用条款](https://www.rcsb.org/pages/policies) · [CC0](https://creativecommons.org/publicdomain/zero/1.0/) · [清单](manifest.json)

| 来源 | 读取范围与预期 | 边界 |
| --- | --- | --- |
| 1HHO mmCIF、PDB | 模型 1 的非对称单元，2,396 个位置。HEM 的作者编号 A 143、B 147 对应 mmCIF 标签链 D、F | 装配 1 有操作 1、2。位置数按展开前统计。PDB 缺少原始标签链 |
| 1HHO 已有结果 | mmCIF 原表 `_refine` 的高分辨率限 2.1 Å、工作集 R 因子 0.223（无量纲），由 PDB REMARK 2、3 交叉核对 | 两字段属于整份结构。R free 缺测 |
| 1AKE mmCIF | 模型 1 的非对称单元，3,816 个位置，替代构象 A、B 各 12 条。两条作者链均有 AP5 215 | 单用 215 或忽略构象会产生歧义 |

当前缺少多模型、插入码、缺坐标位置与跨结构显式映射的独立对照。两份 1HHO 是同一档案的两种表示，计为一个研究样本。

## 复核端

独立复核端使用 Gemmi 0.7.5 读取实际文件，按作者链、残基序号含插入码、组分、原子名与替代构象核对唯一性，并比较 1HHO 两种格式的全部键和 Å 坐标。mmCIF 元数据和原表结果须与清单一致。首次联网准备依赖后可离线重跑。

```sh
uv run --no-project --with gemmi==0.7.5 python examples/fixtures/reference.py
uv run --offline --no-project --with gemmi==0.7.5 python examples/fixtures/reference.py
```

复核人可追加 `--export <仓库外受限目录中的新文件>` 生成独立 JSONL 对照，逐行依次为文件名、上述五个键、X、Y、Z。对照由复核人单独保管。向产品和任务执行端仅提供清单与 data 原始字节。
