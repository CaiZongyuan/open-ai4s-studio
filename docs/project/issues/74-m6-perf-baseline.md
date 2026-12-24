# 74: 建立真实数据集性能基线并定位修复首次拾取超标瓶颈

**What to build:** 性能负责人与后续开发者可以在固定硬件和真实大中小结构上获得统计可靠的冷/热加载、首次拾取、切换与分项内存基线，并定位修复 Stage 1 M5 暴露的首次拾取 p95 超标（267.8 ms > 50 ms）问题。

**Blocked by:** 73 打通任意合法结构的跨入口导入、拾取与历史工作区零回归

**Status:** ready-for-agent

**Progress:** closed

**Owner:** dev-74-perf

**Integrated commit:** 78fcaa05ba71ccc9c4aecb89bea9530c75e024fd

**阶段** M6 · PERF-03 · US-74  
**验收依据** [Stage 2 规划](../../stage2-plan.md) §3，[Stage 2 规格](../stage2-spec.md) S2-D08，[M5 Benchmark](../../benchmarks/m5/README.md)  
**负责范围** 性能分析与基线冻结

## 入口与交付边界

针对 [docs/benchmarks/m5/README.md](../../benchmarks/m5/README.md) 与 [Issue #69](https://github.com/CaiZongyuan/open-ai4s-studio/issues/69) 记录的三大测量与性能缺口，在 `docs/benchmarks/m6/` 建立 Stage 2 基准套件：
1. **真实负载与充足样本量**：使用 70 锁定的真实大中小三档公开结构（彻底替换 M5 人工拼接的四份 1AON 压力集），每档执行 ≥20 次冷加载、≥20 次热加载，并将交互拾取样本量从 M5 的 3 轮扩充至统计稳定样本数（每档 ≥20 次独立点击/拾取，分别统计首次拾取与稳态拾取 p50/p95/max）；
2. **诊断并修复首次拾取延迟**：剖析 `@open-ai4s/molecular-viewer` 首次点击拾取出现 267.8 ms（及压力档 >50 ms）的根因（如首帧拾取缓冲预热、同步索引映射或多余重绘），在不牺牲对象身份校验的前提下优化并给出改前/改后同口径对比；
3. **分项内存与无界面 Core 开销**：区分并分别记录单浏览器渲染进程内存、JS 堆（强制 GC 后 20 轮切换增长率）、WebGL 缓冲估算、可取得的 GPU/整机指标（无法精确取得的单进程显存明确标明工具限制），并补充无界面 Core 解析 `structure-v2` 与精简操作发现的耗时及内存基线。

## Acceptance criteria

- [x] 基准脚本在固定硬件上仅使用 70 的真实公开大中小结构运行，零人工拼接压力数据；记录完整硬件、OS、驱动、浏览器、Node 与 Mol* 版本。
- [x] 冷/热首帧、可拾取、首次拾取、稳态拾取、绘制间隔、20 轮切换后 GC 堆内存增长及无界面 Core 解析/发现耗时均保留原始 `.jsonl` 与分位数汇总（p50/p95/max），不得靠篡改定义或剔除慢样本达标。
- [x] 定位首次拾取 >50 ms 根因并落地修复，提供修复前后同输入同口径对比；核对 Stage 2 初始工程目标（代表性数据首次可用视图 p95 ≤3 s，普通 selection/联动 p95 ≤50 ms，20 轮切换堆增长 ≤10%），未达标项明确列出数据与原因。
- [x] 报告明确区分单进程/JS 堆/WebGL 与整机物理内存，严禁将整机峰值误标为单 Viewer 进程占用；所有测得样本均保留对象计数与独立身份核验通过率。
- [x] 沉淀可重放基准命令与报告至 `docs/benchmarks/m6/README.md`。

## 复验与交接

`docs/benchmarks/m6/` 基准脚本、原始分布数据、优化前后对比与冻结后的 Stage 2 性能预算表。

主责边界为性能分析与基线冻结。执行正式计量时须独占测试设备，避免后台高负载污染分位数。

直接下游为 75 完成 M6 门禁联合复验、操作文档与 M7–M9 拆票准备。交接时附集成提交、原始数据摘要与冻结阈值建议。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人核对原始 `.jsonl` 样本数、失败轮次与优化前后对照，确认未通过删除校验或缩减场景换取指标。

## Comments

2026-12-24 PM created from Stage 2 planning baseline `f0ca7e18d1d47ac769833181405e70b438528d7c` (GitHub Issue #69).

2026-12-24 PM claimed `bb263e0f6e02e04ace0cc66bdd4f3726e2881412` `dev/74-m6-perf-baseline`, isolated worktree `.worktrees/74-m6-perf-baseline`, evidence `.scratch/stage2-m6/74`. Upstream `#73` integrated at `bb263e0f6e02e04ace0cc66bdd4f3726e2881412`. Exclusive benchmark device slot reserved.

2026-12-24 PM integrated candidate `926e0003f454d56a3ca197debc57f1a26ef578c1` into `main` at `78fcaa05ba71ccc9c4aecb89bea9530c75e024fd`. Two independent non-author reviewers (Standards/Correctness + `check-benchmark`/Spec) passed with 0 blocking findings and 0 numeric discrepancies against raw `.jsonl` files. PM post-merge replay (`pnpm build`, `docs/benchmarks/m6/report.mjs`, `examples/fixtures/stage2/verify.mjs`, `molecular-viewer test:pick`, `stage2-viewer.mjs`, `pnpm test:packages`) all passed. Cold first-pick p95 reduced from 166.9/317.7/332.0 ms to 5.9/10.1/8.6 ms (<=50 ms PASS across all 3 real tiers); 20-round switch GC heap growth +4.70% (<=10% PASS); load-time misses (5GJQ cold 3051.6 ms, 6QZP stress tier) and Core `selection.resolve` JSON blob read cost transparently logged in `docs/benchmarks/m6/README.md`. Worktree `.worktrees/74-m6-perf-baseline` removed.
