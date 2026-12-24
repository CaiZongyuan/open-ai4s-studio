# 72: 解除单版本硬编码并升级 Core 多版本契约与历史兼容

**What to build:** 集成开发者与 Agent 宿主可以在多版本操作与 Schema 演进下稳定调用 Core，并先通过轻量按需发现读取当前授权的可用操作清单，再按需获取单条详细 schema，避免全量目录撑爆模型上下文。

**Blocked by:** 无（前置为已集成的 Stage 1 基线 `f0ca7e1` / 票 66）

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** dev-72-contracts

**Integrated commit:** 25f4736990eab6a35204131f6f30e71218040a6d

**阶段** M6 · CONTRACT-02 · US-72  
**验收依据** [Stage 2 规划](../../stage2-plan.md) §2–3，[Stage 2 规格](../stage2-spec.md) S2-D03，[ADR-0006](../../adr/0006-operation-contract-and-built-in-kinds.md)  
**负责范围** 契约与 Core 注册表

## 入口与交付边界

在 `packages/contracts/` 与 `packages/core/` 中解除 Stage 1 遗留的单版本硬编码，为 M6–M9 契约平滑演进铺路：
1. **多版本操作路由**：解除 `packages/contracts/src/operations.ts` 与 `packages/core/src/registry.ts` 中写死的 `version: '1.0.0'`，支持同一操作 ID 并存多个显式版本（如 `1.0.0` 与 `2.0.0`），`getOperation(id, version)`、目录生成（`catalog.json`）、HTTP 路由与 CLI `--version` 均按真实版本调度与校验；
2. **产物 Schema 版本演进框架**：解除 `envelope.schemaVersion` 仅接受 `z.literal(1)` 的死限制，建立按 `(kind, schemaVersion)` 分派校验与读时兼容（不篡改已提交历史字节）；统一 `structure` 与其余内置类型在读取与导出时的版本元数据一致性，保证 Stage 1 `user_version = 8` SQLite 工作区零破坏打开与迁移；
3. **轻量按需发现（控 Agent Token）**：在 `operation.list` / `workspace.inspect` / HTTP / CLI 中支持精简发现模式（仅返回授权后的操作 ID、版本、简短摘要与效果类别，不含冗余完整 JSON Schema），再通过 `operation.describe` 按单条拉取完整输入输出 Schema，对照测量并记录字节缩减比例。

## Acceptance criteria

- [x] 契约包与注册表支持同一操作 ID 注册并调用多个显式版本；重复 `id@version` 或悬空类型引用仍阻止构建；未声明版本明确返回 `NOT_FOUND`。
- [x] `envelope` 与 `store.ts` 支持按 `(kind, schemaVersion)` 演进并保留 `schemaVersion: 1` 既有修订 100% 兼容回读；打开未改动的 Stage 1 `1.0.0-rc.1` 历史 SQLite 工作区零报错、零静默改写旧修订。
- [x] 提供精简操作发现入口（Library、HTTP、TS SDK、Python SDK、CLI 一致），实测对比「全量 JSON Schema 目录」与「精简授权可用列表 + 单条 describe」的响应字节数，确认首轮发现体积大幅下降且可用操作 ID 列表逐项同序一致。
- [x] Stage 1 全部 51 项 `1.0.0` 操作的既有契约测试、权限过滤测试与跨包测试（`pnpm test:packages`）全部通过。
- [x] 留下多版本共存、不兼容版本拒绝、历史工作区打开与发现字节对照的自动化测试与报告。

## 复验与交接

多版本契约目录、Core 注册表与存储兼容改动、轻量发现字节实测与跨入口回归结果。

主责边界为契约与 Core 注册表。先锁定多版本路由与精简发现契约，供 73 与后续 M7–M9 消费。

直接下游为 73 打通任意合法结构的跨入口导入、拾取与历史工作区零回归。交接时附集成提交、目录摘要变化与发现字节对照数据。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人使用一份冻结的 Stage 1 `1.0.0-rc.1` 工作区副本验证只读打开与新版本写入共存，核对精简发现与全量发现权限范围一致。

## Comments

2026-12-24 PM created from Stage 2 planning baseline `f0ca7e18d1d47ac769833181405e70b438528d7c` (GitHub Issue #69).

2026-12-24 PM claimed `44bec85a4900e5e69833181405e70b438528d7c` `dev/72-versioned-contracts`, isolated worktree `.worktrees/72-versioned-contracts`, evidence `.scratch/stage2-m6/72`.

2026-12-24 PM in-review `7a6e18a3b262cd7b31c3d1b6ec817e9cf5021811` Two independent reviewers (`reviewer-72-standards`, `reviewer-72-spec`) flagged 6 surgical defects (readIndex schemaRegistry bypass, loadPackage schemaRegistry forwarding, Studio iframe grant filter on workspace.inspect, background job version idempotency, safeParse header classification, viewer.snapshot unified structure); batched back to `dev-72-contracts`.

2026-12-24 PM integrated `25f4736990eab6a35204131f6f30e71218040a6d` (repaired candidate `a468838c2efc093d0ba7bf486f79c1ff22750701`). Both independent reviewers refreshed and passed Standards + Spec. PM replayed `pnpm build`, `contracts test`, `pnpm test:packages`, `core` versioning/registry/store/jobs/ingest, `cli test`, and `python/sdk` isolated wheel install on integrated `main` (all passed; compact discovery 8,901 B vs full 306,389 B, -97.09%). Ready for `#73` once `#71` integrates.
