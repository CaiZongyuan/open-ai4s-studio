# Open AI4S 公共操作契约（`@open-ai4s/contracts`）

`@open-ai4s/contracts` 定义 Core Library、Core Service（HTTP 协议 1）、TS/Python SDK、CLI 与 Viewer 共用的操作输入/输出契约、12 种内置产物外层 Schema、多版本操作与 Schema 演进框架，以及精简按需操作发现结构。架构边界见 [ADR-0006](../../docs/adr/0006-operation-contract-and-built-in-kinds.md)。唯一运行时依赖为 `zod@4.6.7`（MIT）。

## 核心能力（Stage 2 · M6 冻结）

### 1. 多版本操作定义与路由

解除 Stage 1 写死 `version: '1.0.0'` 的限制：同一操作 ID 可并存多个显式语义版本，构建目录（`catalog.json`）、Core 注册表、HTTP 路由、SDK 与 CLI `--version` 均按 `(id, version)` 精确调度与校验。

- `operations`：当前冻结的 **51 项** `1.0.0` 内置操作。
- `defineOperation(spec)`：声明带显式 `id`、`version`、`description`、`effect`、`permissions`、`mode`（`'sync' | 'job'`）、`kinds`、`errors`、`input`、`output` 的 `OperationContract`。
- `getOperation(id, version?, source?)`：按显式版本查找；省略 `version` 时使用 `defaultOperationVersion(id, source)`（若存在 `'1.0.0'` 则优先 `'1.0.0'`，否则取首个注册版本）。未声明版本在契约层抛错，在 Core / HTTP / CLI 中明确返回 `NOT_FOUND`。
- `listOperationVersions(id, source?)`：列出某一操作 ID 已注册的全部版本号。
- 构建校验（`scripts/registry.mjs`）继续阻止重复 `id@version`、空白版本号、重复产物类型与悬空 `kinds` 引用。

### 2. 按 `(kind, schemaVersion)` 演进的产物 Schema 注册表

解除 `envelope.schemaVersion` 仅接受 `z.literal(1)` 的硬编码，支持每个内置或扩展产物类型独立演进 Schema 版本，并在读取历史数据时无损兼容而不篡改已落盘字节：

- `versionedEnvelope(version)`：生成绑定指定正整数 `schemaVersion` 的严格外层对象 Schema。
- `artifactSchemas`：默认内置的 `ArtifactSchemaRegistry`，注册全部 **12 种**内置产物（`structure`、`selection`、`annotation`、`measurement`、`scene`、`sequence`、`chemical`、`mapping`、`comparison`、`research-record`、`result`、`evidence`），当前默认与支持版本均为 `1`（策略 `preserve-v1`）。
- `createArtifactSchemaRegistry(specs)` 与 `registry.extend(overrides)`：声明 `defaultSchemaVersion`、`supportedSchemaVersions`、`versions` 与可选非破坏性读时适配函数 `readAdapters`（`read()` / `safeRead()` 在内存中克隆并升级旧版本，原存储行保持字节不变）。
- `safeParse(value)` / `safeRead(value)` 显式区分 4 类失败原因：`invalid-envelope`、`unknown-kind`、`unsupported-version`、`invalid-payload`；Core 对未支持 `schemaVersion` 统一返回 `UNSUPPORTED_FORMAT`（`missing: ['schemaVersion']`）。

### 3. 精简操作发现（控 Agent 上下文载荷）

避免在首轮发现时把整份 JSON Schema 目录塞入 Agent 上下文，提供两段式按需发现契约（Library / HTTP / TS SDK / Python SDK / CLI 权限范围与操作顺序完全一致）：

- `workspace.inspect({ projectId?, includeOperations: true })`：返回 `{ workspaceId, availableOperations: OperationSummary[] }`（开启 `includeOperations` 须具备 `operation:read`；未开启时不可传 `projectId`）。
- `operation.list({ projectId?, detail?: 'full' | 'summary' })`：传入 `detail: 'summary'` 仅返回 `OperationSummary`（`id`、`version`、`description`、`effect`、`mode`、`permissions`，不含 `inputSchema` / `outputSchema`）；省略或 `'full'` 返回完整 `OperationDescription[]`。
- `operation.describe({ projectId?, id, version? })`：按操作 ID 与可选版本号拉取单条完整 `OperationDescription`（含 `inputSchema` / `outputSchema`）。

实测载荷对比（详见 [M6 性能基线](../../docs/benchmarks/m6/README.md) 与 [M6 门禁签核报告](../../docs/research/m6-gate-signoff.md)）：

| 发现方式 | 授权操作数 | UTF-8 载荷 (bytes) | 相对全量缩减 |
| --- | ---: | ---: | ---: |
| `operation.list({ detail: 'full' })`（默认本地身份） | 49 | 307,039 | 基线 |
| `operation.list({ detail: 'summary' })`（默认本地身份） | 49 | **8,492** | **-97.23%**（36.2× 更小） |
| `workspace.inspect({ includeOperations: true })`（默认本地身份） | 49 | **8,554** | **-97.21%** |
| `operation.list({ detail: 'summary' })`（含审阅权限全部操作） | 51 | **8,901**（vs 全量 310,631 / `catalog.json` 388,255） | **-97.13%** / **-97.71%** |
| `operation.describe({ id: 'structure.import' })` | 1 | **1,293** | 单条按需拉取 |

### 4. Stage 2 通用结构、离线 MVS 与许可元数据契约

- `structure.import` 输入支持可选 `modelId`、`assemblyId`、`operatorId`、`parserVersion`、`symmetryExpansion`、`source`、`license`、`redistribution`（`'allowed' | 'restricted'`）与 `attribution`。
- `mvs`（[`src/mvs.ts`](src/mvs.ts)）不再硬编码 `1HHO.cif`：允许任意安全相对本地文件名（阻断 `http://`/`https://`/`file://`/`..`），支持 `assembly` 与 `model`（含可选 `model_index`）及通用组件选择器；标准装配实例选择器采用 `'ASM-*'`（读时兼容历史 Stage 1 `'1'`/`'2'`）。
- `projectManifest`（[`src/project.ts`](src/project.ts)）在 `artifacts[]` 条目上携带显式 `license`、`redistribution`（`'allowed' | 'restricted'`）、`source` 与 `attribution`，在 `assets[]` 条目上携带可选 `license` 与 `redistribution`，解除仅允许 `CC0-1.0` 的硬编码白名单。

## 冻结错误码清单（`errorCode`）

公开操作错误 `OperationError.code` 包含 14 个冻结枚举值：

`INVALID_INPUT`、`NOT_FOUND`、`PERMISSION_DENIED`、`UNSUPPORTED_FORMAT`、`UNSUPPORTED_ASSEMBLY`、`UNRESOLVED_SELECTION`、`AMBIGUOUS_MAPPING`、`FRAME_MISMATCH`、`WORKSPACE_BUSY`、`REVISION_CONFLICT`、`CANDIDATE_ALREADY_DECIDED`、`LIMIT_EXCEEDED`、`VIEWER_UNAVAILABLE`、`CANCELLED`。

## 公开导出

- 操作与发现：`operations`、`defineOperation`、`getOperation`、`listOperationVersions`、`defaultOperationVersion`、`summarizeOperation`、`operationSummary`、`operationDescription`、`operationListDetail`。
- 产物与演进：`artifact`、`artifactRef`、`assetRef`、`scopedRef`、`molecularAnchor`、`receipt`、`operationError`、`displayFile`、`resultManifest`、`resultFile`、`evidenceClass`、`redistribution`、`projectManifest`、`projectHistory`、`versionedEnvelope`、`artifactSchemas`、`createArtifactSchemaRegistry`。
- 静态目录导出：`@open-ai4s/contracts/catalog.json`。

## 示例

```ts
import { z } from 'zod';
import {
  artifactSchemas,
  defineOperation,
  getOperation,
  operationDescription,
  summarizeOperation,
  versionedEnvelope,
  type Artifact,
  type OperationInput,
} from '@open-ai4s/contracts';
import catalog from '@open-ai4s/contracts/catalog.json' with { type: 'json' };

// 1. 校验内置操作输入
const input: OperationInput<'structure.import'> = {
  projectId: 'demo',
  name: 'AF-P01116-F1-model_v6.cif',
  uploadId: 'u1',
  format: 'mmCIF',
  source: 'AlphaFold DB v6',
  license: 'CC-BY-4.0',
  redistribution: 'allowed',
};
getOperation('structure.import', '1.0.0').input.parse(input);

// 2. 定义 2.0.0 新版本操作与精简摘要
const v2 = defineOperation({
  id: 'structure.inspect',
  version: '2.0.0',
  description: 'Read indexed structure metadata (v2)',
  effect: 'read',
  permissions: 'artifact:read',
  kinds: ['structure'],
  input: z.strictObject({
    projectId: z.string().min(1),
    ref: z.strictObject({ id: z.string().min(1), revision: z.int().positive() }),
  }),
  output: z.strictObject({ ok: z.boolean() }),
});
const summary = summarizeOperation(operationDescription.parse(catalog.operations[0]));

// 3. 按 (kind, schemaVersion) 扩展 Schema 注册表（例如新增类型或并存 v1/v2）
const matrixV1 = versionedEnvelope(1).extend({
  kind: z.literal('matrix'),
  payload: z.strictObject({ shape: z.tuple([z.int().positive(), z.int().positive()]), metric: z.string().min(1) }),
});
type MatrixArtifact = z.infer<typeof matrixV1>;
const extended = artifactSchemas.extend<Artifact | MatrixArtifact>([{
  kind: 'matrix',
  defaultSchemaVersion: 1,
  supportedSchemaVersions: [1],
  migration: 'preserve-v1',
  versions: { 1: matrixV1 },
}]);

console.log(catalog.operations.length, v2.version, summary.id, extended.supportedVersions('matrix'));
```

## 复验命令

在仓库根目录执行：

```sh
pnpm --filter @open-ai4s/contracts test
node --test packages/core/test/versioning.mjs
```

`contracts test` 会重新构建并生成 `dist/catalog.json`，验证重复类型、重复操作版本与悬空引用拒绝，在仓库外隔离安装本地包并运行严格 TypeScript 编译与多版本/Schema 演进单元测试；`packages/core/test/versioning.mjs` 进一步覆盖 Library、HTTP、TS SDK、Python SDK、CLI 与 Studio iframe 代理的跨入口一致性及 Stage 1（`user_version=8`）零修改只读兼容。
