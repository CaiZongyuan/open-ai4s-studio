# sci-artifact CLI

使用 **Node.js 24.18+** 与 **pnpm 11.22.0**。CLI 可通过已安装的 `sci-artifact` 命令运行，或在仓库构建后直接执行 `node apps/cli/dist/main.js`。使用 `--workspace` 指定本地工作区（默认当前目录）；自定义服务发现目录时，每次调用传入相同的 `--discovery-dir`。

## 命令总览

```sh
sci-artifact --help
sci-artifact serve --workspace <dir> [--discovery-dir <dir>] [--json]
sci-artifact workspace inspect --workspace <dir> [--project <id>] [--include-operations] [--json]
sci-artifact project list --workspace <dir> [--json]
sci-artifact project create --name <name> --workspace <dir> [--json]
sci-artifact structure import <file.cif|file.pdb> --workspace <dir> --project <id> \
  [--name <name>] [--model <id>] [--assembly <id>] [--operator <id>] \
  [--parser-version <ver>] [--license <license>] [--redistribution <allowed|restricted>] [--source <source>] [--json]
sci-artifact selection get --workspace <dir> --project <id> --id <id> --revision <number> [--json]
sci-artifact operation list --workspace <dir> [--project <id>] [--detail <full|summary>|--summary] [--json]
sci-artifact operation describe <operation> --workspace <dir> [--project <id>] [--version <version>] [--json]
sci-artifact operation call <operation> --workspace <dir> --input <file|-> [--project <id>] [--version <version>] [--json]
```

## Stage 2 通用 AIDD 结构导入示例

`structure import` 默认采用 **`structure-v2`**，支持任意合规实验 mmCIF、AlphaFold/Boltz 预测 mmCIF 与受限标准 PDB 子集（支持 `.cif`、`.mmcif`、`.pdb` 扩展名）。不传 `--license` 时优先读取 mmCIF 内嵌 `_pdbx_data_usage`（例如 AlphaFold DB 自动识别为 `CC-BY-4.0`），否则默认 `CC0-1.0`；如需声明内部受限数据以阻断 `share` 导出包外发，可显式设置 `--redistribution restricted`（或 `--license restricted`）。若需要以历史只读口径导入冻结的 Stage 1 三样例原件，可显式传入 `--parser-version archive-v1`。

以下示例在仓库根目录执行（先运行 `pnpm --filter @open-ai4s/cli... build`，将 `PROJECT_ID` 替换为 `project create` 输出的 `output.projectId`）：

```sh
# 1. 创建项目
node apps/cli/dist/main.js project create --name AIDD-Demo --workspace .scratch/cli-demo --json

# 2. 导入蛋白-配体复合物（含插入码、altLoc 与非血红素配体 22U）
node apps/cli/dist/main.js structure import examples/fixtures/stage2/data/2ZC9.cif \
  --workspace .scratch/cli-demo --project PROJECT_ID --source wwPDB --json

# 3. 导入多操作生物装配的指定实例（7VH8 assembly 1 operator 2 -> ASM-2）
node apps/cli/dist/main.js structure import examples/fixtures/stage2/data/7VH8.cif \
  --workspace .scratch/cli-demo --project PROJECT_ID --assembly 1 --operator 2 --json

# 4. 导入多模型 NMR 结构的指定模型（1E0L model 2，同样支持 1E0L.pdb）
node apps/cli/dist/main.js structure import examples/fixtures/stage2/data/1E0L.cif \
  --workspace .scratch/cli-demo --project PROJECT_ID --model 2 --json

# 5. 导入 AlphaFold DB v6 预测结构（自动识别 CC-BY-4.0）
node apps/cli/dist/main.js structure import examples/fixtures/stage2/data/AF-P01116-F1-model_v6.cif \
  --workspace .scratch/cli-demo --project PROJECT_ID --source "AlphaFold DB v6" --json

# 6. 导入受限内部结构（允许 full 本地迁移，阻断 share 对外分享包）
node apps/cli/dist/main.js structure import examples/fixtures/stage2/data/2ZC9.cif \
  --workspace .scratch/cli-demo --project PROJECT_ID --name proprietary-2zc9.cif \
  --license Proprietary-NDA --redistribution restricted --source internal-aidd --json
```

> 注：结构级 `attribution` 字段可通过 `operation call structure.import --input ...` 传入；完整的 `structure-v2` 支持与拒绝矩阵见 [packages/identity/README.md](../../packages/identity/README.md)。

## 精简操作发现与通用调用

推荐 Agent 或脚本先获取授权精简清单（体积相比全量减少约 **97.2%**），再按需拉取单条完整 JSON Schema：

```sh
# 方式 A：一次读取工作区 ID 与授权精简操作摘要
node apps/cli/dist/main.js workspace inspect --workspace .scratch/cli-demo --project PROJECT_ID --include-operations --json

# 方式 B：单独列出精简操作摘要（--summary 等价于 --detail summary）
node apps/cli/dist/main.js operation list --workspace .scratch/cli-demo --project PROJECT_ID --summary --json

# 按需获取单条操作的完整输入/输出 JSON Schema（可用 --version 指定显式操作版本）
node apps/cli/dist/main.js operation describe structure.import --workspace .scratch/cli-demo --project PROJECT_ID --version 1.0.0 --json

# 读取已保存选区或调用任意版本化操作（--input - 从 stdin 读取 JSON）
node apps/cli/dist/main.js selection get --workspace .scratch/cli-demo --project PROJECT_ID --id SELECTION_ID --revision 1 --json
node apps/cli/dist/main.js operation call selection.get --workspace .scratch/cli-demo --input fixed.json --version 1.0.0 --json
```

`fixed.json` 示例：

```json
{"projectId":"PROJECT_ID","ref":{"id":"SELECTION_ID","revision":1}}
```

## 幂等性、服务复用与显式拒绝行为

- **回执与幂等键**：成功时标准输出包含 `output` 与 `receipt`。默认幂等键由操作 ID、版本和输入 JSON 计算，重复提交同一命令返回原回执；需要刻意创建新副本或跨工具重试时，使用 `--idempotency-key <key>`。
- **服务复用**：CLI 通过 TS SDK 发现并复用已有独立服务或宿主挂载服务；工作区空闲时自动临时启服并在命令结束后关闭。运行 `sci-artifact serve --workspace <dir>` 可保持常驻服务（按 Ctrl+C 退出）。若纯 Library 进程持锁，CLI 返回 `WORKSPACE_BUSY`（退出码 `3`），请在原宿主挂载服务或释放工作区后重试。
- **显式拒绝与退出码**：失败时仅写标准错误（启用 `--json` 时输出 `{"error":{"code":...,"message":...,"missing":[...]}}`），且绝不产生半提交或静默映射：

| 退出码 | 对应错误码 | 典型触发场景（均实测验证） |
| ---: | --- | --- |
| `0` | — | 成功 |
| `2` | `INVALID_INPUT` | 参数缺失/冲突、非 `.cif`/`.mmcif`/`.pdb` 扩展名（如 `.sdf`）、截断或缺失坐标的 mmCIF/PDB（`cif-truncated-syntax.cif`、`cif-missing-coords.cif`、`pdb-malformed-coords.pdb`）、不存在的模型（`--model 99`）、协议版本不兼容 |
| `3` | `WORKSPACE_BUSY` | 工作区已被无服务挂载的纯 Core Library 实例独占 |
| `4` | `PERMISSION_DENIED` | 授权令牌失效、越权操作，或对 `redistribution: "restricted"` 产物请求 `project.export`（`mode: "share"`） |
| `1` | 其余服务错误 | `UNSUPPORTED_FORMAT`（如 Hybrid-36 或列溢出 PDB：`pdb-hybrid36-serial.pdb`、`pdb-out-of-range-columns.pdb`）、`UNSUPPORTED_ASSEMBLY`（如未声明操作符 `7VH8.cif --assembly 1 --operator 99` 或多操作装配省略 `--operator`）、`NOT_FOUND`（如未声明操作版本 `--version 9.9.9`）、`SERVICE_UNAVAILABLE` |

## 复验命令

在仓库根目录执行：

```sh
pnpm --filter @open-ai4s/cli test
node --test packages/core/test/stage2-ingest.mjs packages/core/test/versioning.mjs
```

`cli test` 在仓库外隔离安装打包物并核对四种工作区状态、精简发现、无效令牌、协议不兼容与恢复；`stage2-ingest.mjs` 与 `versioning.mjs` 复验全部 Stage 2 真实结构导入、多版本路由与负例退出码。
