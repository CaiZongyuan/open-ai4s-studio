# M2 渲染与保存复测 · 2026-12-16

复用 [M0 的负载、表示、采样和输入摘要](../../../../apps/mol-spike/benchmark/README.md)。Windows 11 10.0.26300、i7-12700H、31.73 GiB、NVMe、Chrome 159.0.8154.59、ANGLE D3D11、RTX 3070 Ti Laptop 8 GiB、驱动 621.47、Mol* 5.14、Node 24.18、1920×1080、DPR 1。项目独占设备期间复测。三档各 20 对新上下文冷导航和同上下文 HTTP 缓存热导航，前三次热载用真实鼠标点击、拖动 30 步、缩放并追加表面。各次保留原始文本解析，独立 Gemmi 核对所有 120 次对象总数和拾取记录，失败 0 次。

| 负载与原子位置 | 冷可拾取 p95，M0 → M2 | 热可拾取 p95，M0 → M2 | 拖动缩放间隔 p95，M0 → M2 | 点击 p95，M0 → M2 |
| --- | --- | --- | --- | --- |
| 1BMF，23,481 | 1156.6 → 2043.0 | 630.6 → 746.3 | 7.0 → 9.2 | 270.1 → 265.0 |
| 1BMF 与 1AON，82,351 | 1397.2 → 1500.2 | 856.5 → 939.2 | 7.1 → 8.8 | 31.7 → 41.8 |
| 人工 4 份 1AON，235,480 | 2124.9 → 2391.1 | 1596.0 → 1769.7 | 8.0 → 13.0 | 56.9 → 55.7 |

时间单位均为 ms，按最近秩计算。每档点击只有 3 次，p95 等于最大值。基础和人工压力档超过 50 ms 目标，分别高出 215.0 和 5.7 ms。常规和压力分别有 1/103、2/109 个绘制间隔超过 33 ms。基础冷可拾取比 M0 慢 886.4 ms。绘制提交间隔来自 Mol* didDraw。#59 性能负责人需复查首次选择和启动长尾。实测 JS 堆和 WebGL 分配快照上限分别为 281.09 和 1436.78 MiB，整机已用内存 100 ms 采样峰值 16.67 GiB。完整进程和驱动峰值、预索引路径仍待测。详见[逐轮数据](rerun.jsonl)。

## 公开 Viewer 与 Core

[切换脚本](../budgets.mjs)使用 #4 已核验的 1AKE 和 1HHO，在同一离线页面同一个 Viewer 内往返 20 轮，固定本地字节缓存。每次等可拾取的 ready，核对 3,816 和 2,396 个对象、原始索引首个 ID 和旧 WebGL 上下文释放。两份样例就绪时间 p95 分别为 272.0 和 280.5 ms。上述大样例在 M0 渲染宿主复测，尚未进入 Core 的可保存档案范围。

- 每轮完成选择后，Core 后台导入 1AKE。在校验进度 65,536 字节时同步写入一条 1HHO 标注，调用至持久化回执 p95 为 9.33 ms，低于 250 ms。奇数轮取消，偶数轮完成。200 ms 后检查终态，用 CDP 强制回收后取 JS 堆。首末各五轮中位数为 39.30 和 41.99 MiB，增幅 6.85%，低于 10%。此指标仅覆盖页面 JS 堆。卸载后画布移除，重开工作区读回 20/20 条原标注和锚点，10 次取消均未追加结构。
- 压力故障单列一次。最小性能宿主追加 Gaussian 表面，然后用 WEBGL_lose_context 触发真实丢失事件。脚本重新加载，保留空间填充、暂停追加表面并显示降级说明，重新检查 235,480 个位置、原实例槽位和记录 33096。此项覆盖宿主重载恢复，Studio 自动降级和超大资产保存待 #59。序列与比较联动按 M4 复测。

## #34 复验入口

仓库根运行首行即可查看保存的分位和末轮曲线。完整重放先按 #7 准备两个 CIF。输入和输出均使用绝对路径，输出文件名每次新建，正式计量期间独占测试机。

~~~sh
node packages/molecular-viewer/test/baseline/report.mjs
pnpm install --frozen-lockfile
pnpm --filter @open-ai4s/core... --filter @open-ai4s/molecular-viewer... build
node apps/mol-spike/benchmark/run.mjs INPUTS RERUN.jsonl 20
uv run --no-project --with gemmi==0.7.5 python apps/mol-spike/benchmark/verify.py INPUTS RERUN.jsonl
pnpm --filter @open-ai4s/molecular-viewer exec node test/budgets.mjs INPUTS SWITCHES.jsonl
node packages/molecular-viewer/test/baseline/report.mjs RERUN.jsonl SWITCHES.jsonl
~~~
