# 75: 完成 M6 门禁联合复验、操作文档与 M7–M9 拆票准备

**What to build:** PM 与集成开发者可以基于冻结的 M6 契约、支持矩阵、兼容回归结果、性能基线与关键操作复现录屏签核 M6 门禁，从而正式解锁 M7–M9 的并行拆票与开发。

**Blocked by:** 74 建立真实数据集性能基线并定位修复首次拾取超标瓶颈

**Status:** ready-for-agent

**Progress:** closed

**Owner:** dev-75-gate

**Integrated commit:** 1049d712e0735068686a7ecfcabebd4ed378c48c

**阶段** M6 · GATE-M6 · US-75  
**验收依据** [Stage 2 规划](../../stage2-plan.md) §3，[Stage 2 规格](../stage2-spec.md) S2-D02–D03、Testing Decisions，[Issue #69](https://github.com/CaiZongyuan/open-ai4s-studio/issues/69) M6 Gate  
**负责范围** M6 门禁验收与文档

## 入口与交付边界

对照 [Issue #69](https://github.com/CaiZongyuan/open-ai4s-studio/issues/69) 的 M6 Gate 逐项联合复验：
1. **端到端门禁重放**：在不修改历史 Stage 1 工作区的前提下，用空白环境或发布物验证新 AIDD 公开样例经 SDK / CLI / Service 导入、在 Viewer 中正确拾取、保存、重开与导出，并复验全部不支持/畸形/歧义负例均显式拒绝无静默映射；
2. **文档对齐**：更新 `packages/identity/README.md`、`packages/contracts/README.md`、`apps/cli/README.md`、`python/sdk/README.md` 与 `README.md`/`README.zh-CN.md` 中关于输入范围的表述，如实标注 `structure-v2` 支持矩阵、`archive-v1` 历史只读兼容与已知限制；
3. **关键复现录屏与 M7–M9 拆票输入**：按 Stage 2 策略（M6 不做完整配音长片），留存关键复现操作录屏（历史工作区打开 + 新 AIDD 真实结构跨入口导入拾取 + 畸形/越界文件拒绝）与自动化验收报告，整理 M6 冻结契约清单供 PM 拆解 M7、M8、M9 子票。

## Acceptance criteria

- [x] 完整复跑 `pnpm test:packages`、Gemmi 独立身份对照、Stage 1 历史工作区回归、M6 真实数据集性能基准与跨入口（Library / Service / TS SDK / Python SDK / CLI / Viewer）集成验收，全部绿灯并记录确切集成 SHA。
- [x] `packages/identity/README.md` 与用户/Agent 文档清晰列出 `structure-v2` 支持/拒绝矩阵、错误码、`archive-v1` 历史兼容规则与精简操作发现示例。
- [x] 留存 M6 关键操作无剪辑复现录屏及可复核报告（含环境、输入摘要、通过项、失败负例与未覆盖项）。
- [x] 输出 M6 门禁签核记录与 M7–M9 拆票前置检查清单（确认无未决 M6 契约阻塞项；独立记录 76 真人校准进展，不混淆技术门禁与人工走查）。

## 复验与交接

M6 门禁验收报告、更新后的开发者/Agent 文档、关键复现录屏与 M7–M9 拆票检查清单。

主责边界为 M6 门禁验收与文档。门禁通过并合入集成分支后，PM 据此发布 M7–M9 交付票。

直接下游为 M7–M9 拆票阶段（待本票签核后由 PM 发布至 `dispatch.json`）。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从干净构建复跑文档中的每条命令，核实文档声明范围与代码实测边界完全一致。

## Comments

2026-12-24 PM created from Stage 2 planning baseline `f0ca7e18d1d47ac769833181405e70b438528d7c` (GitHub Issue #69).

2026-12-24 PM claimed `78fcaa05ba71ccc9c4aecb89bea9530c75e024fd` `dev/75-m6-gate-and-docs`, isolated worktree `.worktrees/75-m6-gate-and-docs`, evidence `.scratch/stage2-m6/75`. Upstream `#74` integrated at `78fcaa05ba71ccc9c4aecb89bea9530c75e024fd`.

2026-12-24 PM integrated repaired candidate `619e28fa830e08036008a12f938ed00385bbe844` into `main` at `1049d712e0735068686a7ecfcabebd4ed378c48c`. Two independent non-author reviewers (Docs/Command Replay + Gate Spec/Visual Evidence) caught 2 blocking defects on initial candidate `afc0c22` (1 corrupted 39-char commit SHA and 10 local absolute paths in `docs/research/m6-gate-signoff.md`), both fixed in `619e28f` and independently re-verified PASS (all 136/136 links, 15/15 40-char SHAs, 0 leaked local paths, README TS/CLI/Python/Gemmi commands replayed, 26.28 s unedited recording SHA-256 + 7 keyframe PNGs visually inspected). PM post-merge replay (`pnpm build`, `node docs/research/m6-gate-replay.mjs`, `pnpm test:packages`) passed on `main`. Worktree `.worktrees/75-m6-gate-and-docs` removed. M6 technical gate signed off (zero unresolved M6 contract blockers); `#76` (`ready-for-human`) tracked separately and remains open pending real researcher walk-through.
