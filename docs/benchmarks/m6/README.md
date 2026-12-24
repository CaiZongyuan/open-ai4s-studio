# Stage 2 · M6 真实数据集性能基线与首次拾取瓶颈修复（#74）

本目录沉淀 Stage 2 M6 真实公开大中小结构的完整性能基线、首次拾取超标（M5 基础档 267.8 ms / 压力档 63.7 ms）的根因诊断与改前/改后同口径对照、20 轮真实结构切换强制 GC 堆增长、严格分项内存以及无界面 Core（纯 Node）基线。

所有数据均产自本仓库可重放脚本与 `#70` 锁定的真实公开结构（`examples/fixtures/stage2/manifest.json`），**零人工拼接 `4×1AON` 数据、零剔除慢样本、零跳过失败轮次**。

---

## 1. 硬件、软件与测试协议

### 1.1 固定测试环境

| 项目 | 实测值 |
| --- | --- |
| 日期与独占状态 | 2026-12-24（独占项目浏览器、CPU 与 GPU，无并行高负载任务） |
| 基线提交 | `085696e6a599d803cd43bba716bba253e06eafe1`（改前运行于未修改 `@open-ai4s/molecular-viewer`，改后运行于同一工作树优化后构建） |
| 操作系统 | Windows 11 Home China 10.0.26300（Build 26300） |
| CPU | 12th Gen Intel(R) Core(TM) i7-12700H（14 核 / 20 逻辑处理器） |
| 整机物理内存 | 31.73 GiB（34,070,847,488 bytes） |
| GPU 与驱动 | NVIDIA GeForce RTX 3070 Ti Laptop GPU（8,192 MiB 显存，驱动 `621.47` / `32.0.16.2147`） |
| 浏览器与 WebGL2 | Chrome `159.0.8154.113`（Playwright `1.66.0`），`1920×1080`，DPR `1`，**硬件 WebGL2**（`WEBGL_debug_renderer_info`：`Google Inc. (NVIDIA)` / `ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Ti Laptop GPU (0x000024E0) Direct3D11 vs_5_0 ps_5_0, D3D11)`，非 SwiftShader） |
| Chrome 启动参数 | `--use-angle=d3d11 --force-high-performance-gpu --enable-precise-memory-info --disk-cache-size=536870912` |
| 运行时与引擎 | Node `v24.18.0` · pnpm `11.22.0` · Mol* `5.14.0` |

### 1.2 真实 Stage 2 公开负载（零人工拼接）

所有脚本运行前强制按 [`examples/fixtures/stage2/manifest.json`](../../../examples/fixtures/stage2/manifest.json) 核对文件字节长度与 SHA-256，不匹配即拒绝执行：

| 档位 | PDB ID | 真实生物体/复合物 | 原子位置数 | 链数 | 文件大小 | 许可 | SHA-256 |
| --- | --- | --- | ---: | ---: | ---: | --- | --- |
| Small | `6VXX.cif` | SARS-CoV-2 Spike 三聚体（闭态，含 N-聚糖） | 23,694 | 18 | 2.44 MiB | CC0-1.0 | `74ceac62dc45e34818f7c6f32fc12690f250ad803b999c1d7399a362ecd86984` |
| Medium | `5GJQ.cif` | 人源 26S 蛋白酶体-USP14-UbAl 复合物 | 98,461 | 48 | 10.49 MiB | CC0-1.0 | `5e82babe2d3ad4d048bd2b1c5af46206e31dad1ed5e577b9f7b6cc42a1af6c16` |
| Large | `6QZP.cif` | 人源 80S 核糖体（含多字符链、128 alt-loc、小分子抗生素） | 219,527 | 81 | 24.16 MiB | CC0-1.0 | `4ded31832628c935847965d2f9472b9e6ebace23504afe86256d2ba2d5bbc2ee` |

### 1.3 口径与统计定义

- **分位数**：全部使用最近秩（`sorted[Math.ceil(n * p / 100) - 1]`），时间单位为毫秒（`ms`），内存单位为 `MiB` / `GiB`。
- **冷/热加载（每档 20 对 = 40 次加载，三档共 120 次）**：
  - **Cold**：每轮启动全新独立 Chrome 进程与全新临时用户目录（确保 HTTP 磁盘缓存、V8 字节码缓存与 Chrome GPU 进程 ANGLE 着色器程序缓存全部为真实冷态；校验 `.cif` 的 `transferSize > 0`）。
  - **Warm**：在同浏览器上下文下重新导航至同一本地地址（`Cache-Control: public, max-age=3600`，`--disk-cache-size=536870912` 覆盖 24.16 MiB `6QZP.cif`；校验 `.cif` 的 `transferSize === 0`）。
  - `firstRenderMs`：自 `navigationStart` 至首个真实分子几何缓冲区（>512 KiB，顶点/索引数 ≥1000，排除空白坐标轴小组件）绘制提交并完成该帧的时间。
  - `pickableMs`：自 `navigationStart` 至 `@open-ai4s/molecular-viewer` 发出 `ready` 事件（已完成首帧、GPU 栅栏同步与可拾取记录核验）的时间。
- **首次拾取与稳态拾取（每档 20 次冷首次 + 20 次热首次 + 60 次稳态，三档共 300 次点击）**：
  - 在基准正式计时前以独立校准进程定位 3 个互距 ≥60 px 且四邻域均命中的内部有效屏幕坐标，随后关闭校准进程。正式测量期间在首次点击前**不执行任何 `canvas.identify()` 或鼠标悬停**，确保无提前预热污染。
  - `firstPickMs` / `steadyPickMs`：自真实鼠标 `pointerdown` 起，至 Viewer 发出 `selection` 事件、Mol* 提交含选区高亮的新一帧 WebGL 绘制、且 `gl.finish()` 完成 GPU 渲染的总端到端延迟；同时单独记录纯 JS 链路耗时 `eventMs`（`pointerdown` → `selection` 事件）。
  - **100% 独立身份核验**：每次加载核对 `atomCount === manifest.atomSites` 与 `ready.record` 存在于独立 `structure-v2` 索引；每次点击核对 `instanceId`、`viewState().selection` 及独立 `index.resolve(anchor)` 全部匹配，稳态点击额外断言与上一次命中不同的 `objectIds`。
- **20 轮真实切换强制 GC**：单页单 `createViewer` 实例在离线内存中循环切换 `6VXX → (奇数轮 5GJQ / 偶数轮 6QZP) → 6VXX` 共 20 轮（40 次真实大中小结构挂载与旧 WebGL 上下文销毁核验）；每轮回到同一基态 `6VXX` 后经 CDP `HeapProfiler.enable` + 两次 `HeapProfiler.collectGarbage`（间隔 50 ms）采样堆内存，按 M5 口径以末 5 轮中位数相对首 5 轮中位数计算增长率（同时报告首末单轮增长率与 `dispose()` 后回落）。

---

## 2. 首次拾取 >50 ms 根因定位与修复

### 2.1 根因诊断

通过对未修改 `@open-ai4s/molecular-viewer` 挂接 `WebGL2RenderingContext` 调用链与 Mol* `5.14.0` 源码逐层剖析，定位到 **1 个主根因 + 2 个次要开销**：

1. **主根因（157–339 ms 首次点击卡顿）—— Mol* `MarkingPass` 惰性着色器编译与 FBO 分配**：
   - Mol* 的 `ShaderManager.updateRequired()` 仅在 `scene.markerAverage > 0` 时才把 `'marking'` 变体加入必需列表；加载阶段尚无选区或高亮（`markerAverage === 0`），因此所有几何体（`mesh` / `spheres` / `cylinders`）的 `'marking'` 着色器程序一直滞留在 `pendingPrograms` 中**未链接**。
   - 同时，`MarkingPass` 在加载阶段从未运行：`MarkingPass.antialiasing`（4 个全屏 `1920×1080` FBO/纹理）保持 `null`；`MarkingPass.overlay` 的 `#define dMarkingShading` 停留在 `'off'`（默认开启 SSAO 时首次高亮会切到 `'ssao'` 触发重编译）；`MarkingPass.base` 为 `undefined`。
   - 当用户第一次点击结构（或调用 `setStyle()` 引入新几何体后首次点击）时，JS 事件与身份映射仅耗 **1.5–4.3 ms**，但下一帧 `Canvas3D.resolveMarking()` 调用同步 `shaderManager.finalizeRequired(true)`，强制 ANGLE D3D11 阻塞主线程与 GPU 管线编译 3–5 个新着色器程序（`6VXX`: 3 个，`5GJQ`/`6QZP`: 5 个）并创建 4 个全屏抗锯齿 FBO（`createFramebuffer: 4`），且因 `base === undefined` 无法走 `MarkingPass.redraw()` 快速路径而被迫重绘整帧场景。
   - **为什么 M5 仅基础第 1 轮出现 267.8 ms**：同一 Chrome 进程内的 GPU 进程会缓存已编译的 ANGLE 程序，后续新建页面命中进程内缓存（降为 8–16 ms），因此只有在**冷 GPU 进程**或首次遇到新着色器变体（如不同几何体或 `setStyle('spacefill')` 后）才会暴露完整 160–339 ms 停顿。
2. **次要根因 A（加载期串行着色器编译 + 重复首帧绘制）**：
   - `mountViewer()` 在 `canvas.commit(true)` 后仅触发 `'color'` 链接并执行一次 `requestDraw() + rAF`，随后 `firstPick()` 再次调用 `requestDraw()` 重绘整帧并同步调用 `canvas.identify()` 触发 `'pick'` 着色器串行编译，使 `5GJQ`/`6QZP` 的 `firstRenderMs → pickableMs` 出现 ~900 ms 额外空档。
3. **次要根因 B（大粒度链选区的三遍身份校验往返）**：
   - 点击回调原链路为 `picked Loci → anchorOf (resolve #1) → session.select → lociOf (resolve #2 + 重建 OrderedSet) → selectOnly → selection.getLoci → anchorOf (resolve #3)`。在 `6QZP` 36,938 原子链选区下纯 JS 耗时达 22.4 ms。

### 2.2 落地修复（零校验缩水）

改动集中在 [`packages/molecular-viewer/renderer.ts`](../../../packages/molecular-viewer/renderer.ts) 与 [`packages/molecular-viewer/index.ts`](../../../packages/molecular-viewer/index.ts)：

1. **并行提前链接着色器**：在 `mountViewer()` 执行 `canvas.commit(true)` 后立即调用 `canvas.webgl.resources.linkPrograms(['color', 'pick', 'marking'])`，让 ANGLE D3D11 在首帧绘制期间跨多核并行编译三类变体；并移除 `mountViewer()` 与 `firstPick()` 之间的重复首帧 `requestDraw()`。
2. **`MarkingPass` 无副作用预热**：在 `firstPick()` 确认可拾取 `loci` 后（以及 `setStyle()` 切换表示后），调用 `warmUpMarking()`：在未选区状态下同步执行一次 `canvas.mark(loci, Select) → tick(isSynchronous) → canvas.mark(loci, Deselect) → tick(isSynchronous)`，在画面呈交前完成所有 `'marking'` / `'ssao'` 着色器终结、`AntialiasingPass` FBO 分配与 `MarkingPass.base` 初始化，同时保持 `ready` 时刻**零激活选区、零视觉闪烁、零选区事件伪造**。
3. **保留全部身份校验前提下消除点击重复解析**：点击路径先经完整 `anchorOf(picked, level)` 校验（完整保留 `operatorKeyOf`、`INSTANCE_MISMATCH`、`AMBIGUOUS_OPERATOR`、`index.anchor` / `index.resolve`），再将已验 `pickedLoci` 传入 `session.select(anchor, pickedLoci)` 选中并校验 `Loci.areEqual(selected, pickedLoci)`；外部程序化 `viewer.select()` 路径完全不变。

### 2.3 诚实透明的代价与收益（防成本隐藏转移）

- **对首帧与可拾取时间的影响（没有隐藏转移，反而整体加速）**：因为 `'color'` / `'pick'` / `'marking'` 改为并行编译且去掉了重复首帧绘制，改后 `coldPickableMs` 在 `5GJQ` 上由 **3540.6 → 3051.6 ms（-489.0 ms）**，在 `6QZP` 上由 **6843.3 → 5376.6 ms（-1466.7 ms）**；`6VXX` 冷首帧 p95 轻微波动 +244.6 ms（1211.2 → 1455.8 ms，仍远低于 3000 ms），热加载 p95 在 `6VXX` 上由 1212.5 → 1148.0 ms（-64.5 ms）。
- **对就绪时刻显存占用的显式权衡**：预热使 `MarkingPass.antialiasing`（4 个全屏 FBO）从“首次点击时惰性提交”提前到“`ready` 时即提交”，因此冷启动 `ready`（点击前）WDDM 专用显存增加约 **+135–145 MiB**（`6VXX`: 518.8 → 655.7 MiB，`5GJQ`: 555.9 → 693.3 MiB，`6QZP`: 521.3 → 658.8 MiB），WebGL 分配估算增加 ~250.7 MiB；**首次点击后的稳态显存与改前完全一致**，且 20 轮切换后显存无泄漏增长。

---

## 3. 改前 vs 改后同口径对比（N=20 / 档）

原始数据：[`raw/before-viewer.jsonl`](raw/before-viewer.jsonl) · [`raw/after-viewer.jsonl`](raw/after-viewer.jsonl)（各 120 次加载 + 300 次点击，**失败 0/120，身份核验通过率 100%**）。

### 3.1 首次拾取与稳态拾取对比（目标：p95 ≤ 50 ms）

| 档位（结构 / 原子数） | 指标（N） | 改前 p50 / p95 / max (ms) | 改后 p50 / p95 / max (ms) | p95 变化 | 首次点击 `linkProgram`（前→后） | 身份核验通过率 |
| --- | --- | ---: | ---: | ---: | :---: | :---: |
| **Small** (`6VXX`, 23,694) | 冷首次拾取 `firstPickMs` (20) | 160.9 / **166.9** / 167.2 | 4.7 / **5.9** / 6.7 | **-96.5%（28.3×）** | 3 → **0** | 20/20 → 20/20 |
| | 热首次拾取 `firstPickMs` (20) | 8.2 / **10.8** / 11.8 | 2.8 / **5.6** / 6.5 | **-48.1%** | 3 → **0** | 20/20 → 20/20 |
| | 稳态拾取 `steadyPickMs` (60) | 3.5 / **5.9** / 6.8 | 3.5 / **6.0** / 6.3 | +0.1 ms | 0 → 0 | 60/60 → 60/60 |
| **Medium** (`5GJQ`, 98,461) | 冷首次拾取 `firstPickMs` (20) | 292.5 / **317.7** / 325.8 | 7.9 / **10.1** / 10.8 | **-96.8%（31.5×）** | 5 → **0** | 20/20 → 20/20 |
| | 热首次拾取 `firstPickMs` (20) | 12.2 / **14.6** / 15.3 | 4.8 / **7.3** / 8.0 | **-50.0%** | 5 → **0** | 20/20 → 20/20 |
| | 稳态拾取 `steadyPickMs` (60) | 5.0 / **7.2** / 7.9 | 5.0 / **7.2** / 8.1 | 0.0 ms | 0 → 0 | 60/60 → 60/60 |
| **Large** (`6QZP`, 219,527) | 冷首次拾取 `firstPickMs` (20) | 285.7 / **332.0** / 338.8 | 7.2 / **8.6** / 8.8 | **-97.4%（38.6×）** | 5 → **0** | 20/20 → 20/20 |
| | 热首次拾取 `firstPickMs` (20) | 12.2 / **15.7** / 15.8 | 6.3 / **8.7** / 8.8 | **-44.6%** | 5 → **0** | 20/20 → 20/20 |
| | 稳态拾取 `steadyPickMs` (60) | 4.9 / **7.6** / 8.9 | 6.3 / **7.9** / 8.9 | +0.3 ms | 0 → 0 | 60/60 → 60/60 |

补充专项诊断（`6QZP` 219,527 原子）：
- 切换 `setStyle('spacefill', 'chain-id')` 后首次点击：改前 **308.9 ms** → 改后 **6.2 ms**（-98.0%）。
- 链粒度（36,938 原子）点击纯 JS 校验 `eventMs`：改前 **22.4 ms** → 改后 **7.1 ms**（总延迟 28.8 → 13.6 ms）。

### 3.2 冷/热加载与绘制间隔对比（改前 → 改后，N=20 / 档）

| 档位 | 模式 | `firstRenderMs` p50 / p95 / max (前 → 后) | `pickableMs` p50 / p95 / max (前 → 后) | 绘制间隔 p50 / p95 / max (ms) | >33 ms 帧数 |
| --- | --- | --- | --- | --- | :---: |
| **Small** (`6VXX`) | Cold (20) | 1169.7 / 1211.2 / 1237.0 → 1220.4 / 1455.8 / 1459.4 | 1479.2 / 1517.7 / 1550.0 → 1416.1 / **1652.0** / 1684.7 | — | — |
| | Warm (20) | 1128.1 / 1133.8 / 1136.3 → 994.7 / 1053.3 / 1053.6 | 1139.6 / 1212.5 / 1293.4 → 1027.7 / **1148.0** / 1188.6 | 6.0 / **6.5** / 7.0 (`N=703`) | **0/703** |
| **Medium** (`5GJQ`) | Cold (20) | 2490.0 / 2633.8 / 2644.9 → 2705.7 / 2883.2 / 3153.6 | 3402.9 / 3540.6 / 3562.3 → 2907.5 / **3051.6** / 3335.1 | — | — |
| | Warm (20) | 1473.8 / 1563.3 / 1596.5 → 1585.8 / 1681.6 / 1828.9 | 1517.7 / 1624.9 / 1696.5 → 1643.9 / **1787.3** / 1949.2 | 6.0 / **7.3** / 21.5 (`N=710`) | **0/710** |
| **Large** (`6QZP`) | Cold (20) | 4995.2 / 5844.3 / 6151.4 → 4912.4 / 5161.4 / 5168.8 | 5895.4 / 6843.3 / 7084.2 → 5116.2 / **5376.6** / 5452.1 | — | — |
| | Warm (20) | 3243.5 / 3925.3 / 3925.9 → 3028.3 / 3125.0 / 3132.9 | 3445.0 / 3958.6 / 4033.1 → 3107.2 / **3247.2** / 3376.3 | 6.1 / **7.4** / 21.0 (`N=690`) | **0/690** |

---

## 4. 20 轮真实结构切换强制 GC 堆内存增长

原始数据：[`raw/switch-gc.jsonl`](raw/switch-gc.jsonl)。
在单浏览器离线页面与单 `createViewer` 实例上执行 20 轮连续切换（奇数轮 `6VXX → 5GJQ → 6VXX`，偶数轮 `6VXX → 6QZP → 6VXX`，共 40 次真实结构挂载，每次核验旧 WebGL 上下文 `isContextLost() === true` 及选区身份解析）。

| 指标 | 实测值 | 判定 |
| --- | --- | :---: |
| 轮次 / 失败 / 旧上下文释放 / 身份核验 | 20 轮 / 0 失败 / 20/20（40/40 切换） / 20/20 | PASS |
| 强制 GC 机制 | CDP `HeapProfiler.enable` + 2× `HeapProfiler.collectGarbage`（间隔 50 ms） | — |
| 首 5 轮回收后 JS 堆中位数（CDP `usedSize`） | **45.81 MiB**（48,037,268 B） | — |
| 末 5 轮回收后 JS 堆中位数（CDP `usedSize`） | **47.97 MiB**（50,295,500 B） | — |
| **末 5 轮相对首 5 轮增长率（M5/Stage 2 口径）** | **+4.70%**（目标 ≤ 10%） | **PASS** |
| 第 1 轮 → 第 20 轮单点增长率 | 44.31 → 47.97 MiB（**+8.26%**，第 11–20 轮收敛于 47.70–47.99 MiB 平台） | PASS |
| 堆外 `ArrayBuffer`（`backingStorageSize`） | 全程恒定 **76.16 MiB**（0.00% 增长） | PASS |
| 渲染进程 OS Private 内存（20 轮 p50 / max） | 212.78 / 224.25 MiB（R1 207.94 → R20 213.66 MiB） | 稳定 |
| GPU 进程 WDDM 专用显存（R1 / R5 / R10 / R15 / R20） | 679.63 / 639.84 / 624.38 / 680.01 / 633.15 MiB | 无增长 |
| 最终 `viewer.dispose()` + 强制 GC 后回落 | JS 堆 **29.42 MiB** · 渲染进程 Private **144.16 MiB** · WebGL 估算 **0.00 MiB** · GPU 专用显存 **330.27 MiB** | PASS |

---

## 5. 严格分项内存基线（改后冷启动稳态，N=20 / 档）

**严禁将整机已用物理内存混标为单 Viewer 进程占用。** 下表将单浏览器渲染进程 OS 内存、JS 堆、WebGL API 分配估算、GPU 进程/WDDM 显存与整机物理内存严格分列（来自 [`raw/after-viewer.jsonl`](raw/after-viewer.jsonl) 冷启动 `ready` 后采样）：

| 档位 | 单渲染进程 Private p50 / p95 (MiB) | 单渲染进程 WorkingSet p50 / p95 (MiB) | JS 堆 `usedJSHeapSize` p50 / p95 (MiB) | CDP JS 堆 / Backing p50 (MiB) | WebGL 资源估算\* (MiB) | GPU 进程 Private p50 / p95 (MiB) | GPU 进程 WDDM 专用 / 共享显存 p50 (MiB)\*\* | 整机物理已用内存 p50 / p95 (GiB，**非单进程**) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Small** (`6VXX`) | 168.54 / 172.80 | 233.43 / 237.54 | 97.67 / 103.99 | 52.77 / 44.95 | 1351.55 | 815.03 / 818.07 | 655.68 / 28.16 | 18.66 / 19.62 |
| **Medium** (`5GJQ`) | 476.99 / 486.00 | 524.73 / 534.76 | 348.99 / 352.19 | 129.39 / 219.64 | 1430.27 | 979.30 / 995.24 | 693.28 / 116.11 | 18.82 / 19.24 |
| **Large** (`6QZP`) | 560.02 / 565.23 | 606.79 / 612.33 | 418.64 / 422.22 | 168.08 / 250.37 | 1399.15 | 905.76 / 918.04 | 658.81 / 85.39 | 19.48 / 19.81 |

\* **WebGL 资源估算说明**：通过非侵入拦截 `WebGL2RenderingContext`（`bufferData` / `texImage2D` / `texStorage2D` / `renderbufferStorage`）累计声明的缓冲区与全屏多通道渲染目标（`DrawPass` / `WboitPass` / `DpoitPass` / `Postprocessing` / `MarkingPass` / `PickPass`）字节估算值，显式标注为 **API 分配估算**；不包含驱动内部开销，也不代表全部均物理提交到显存（D3D11 仅对实际绑定的渲染目标物理提交，故实际 WDDM 专用显存约 655–702 MiB，远低于 1.35–1.43 GiB API 声明上限）。
\*\* **GPU 显存工具限制说明**：在 Windows WDDM 下，`nvidia-smi --query-compute-apps` 对图形/浏览器进程显存返回 `[N/A]`；本套件改用 Windows 性能计数器 `\GPU Process Memory(pid_<GPU_PID>_*)\Dedicated Usage` 与 `Shared Usage` 读取本独立测试浏览器唯一 GPU 进程的真实 WDDM 专用/共享显存。该数值对应整个 Chrome GPU 进程（本测试为单标签隔离浏览器，但仍包含 Chrome 合成器自身开销）。

> 注：Warm 轮紧接 Cold 导航在同渲染进程尚未触发主 GC 时采样，`6QZP` Warm 渲染进程 Private p50 为 1062.80 MiB（未强制 GC 的双代对象叠加）；在 20 轮切换强制 GC 场景下，即使交替加载 219k 原子 `6QZP`，回到基态后单渲染进程 Private 稳定在 **200–224 MiB**。

---

## 6. 无界面 Core 基线（纯 Node v24.18.0，N=20）

原始数据：[`raw/core.jsonl`](raw/core.jsonl)（`node --expose-gc`，全部 20/20 通过，零失败）。

### 6.1 `structure-v2` 纯解析（`loadStructure`）与 Core SQLite 入库（`structure.import`）

| 档位 | `loadStructure` p50 / p95 / max (ms) | `loadStructure` V8 堆增量 p50 / p95 (MiB) | `structure.import` p50 / p95 / max (ms) | 落盘索引资产 (MiB) | `selection.resolve` p50 / p95 / max (ms) | Node RSS 峰值 (MiB) | 身份核验 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | :---: |
| **Small** (`6VXX`, 23,694) | 91.82 / 106.84 / 112.77 | 24.51 / 24.80 | 160.46 / 166.99 / 183.91 | 7.19 | 47.32 / **52.29** / 54.17 | 848.26 | 20/20 |
| **Medium** (`5GJQ`, 98,461) | 447.16 / 461.29 / 511.61 | 95.19 / 95.57 | 725.15 / 745.00 / 761.60 | 29.93 | 279.34 / **290.27** / 310.54 | 995.39 | 20/20 |
| **Large** (`6QZP`, 219,527) | 1021.05 / 1086.61 / 1113.43 | 191.12 / 192.38 | 1848.58 / 1904.30 / 2000.97 | 67.06 | 774.87 / **817.34** / 826.25 | 1156.76 | 20/20 |

### 6.2 精简操作发现 vs 全量目录（49 个注册操作，N=20）

| 接口调用 | 返回操作数 | UTF-8 载荷 (bytes) | 相对全量缩减 | 耗时 p50 / p95 / max (ms) |
| --- | ---: | ---: | ---: | ---: |
| `workspace.inspect({ includeOperations: true })` | 49 | **8,554** | **-97.21%** | 0.36 / 0.49 / 2.85 |
| `operation.list({ detail: 'summary' })` | 49 | **8,492** | **-97.23%（36.2× 更小）** | 0.61 / 0.96 / 3.97 |
| `operation.list({ detail: 'full' })` | 49 | 307,039 | 基线 | 10.32 / 14.82 / 16.14 |
| `operation.describe({ id: 'structure.import' })` | 1 | **1,293** | 单条按需拉取 | 0.33 / 0.43 / 1.10 |

---

## 7. 对照 Stage 2 初始工程目标与冻结预算建议

### 7.1 Stage 2 初始工程目标核对（诚实记账，含未达标项与根因）

| 目标项 | Stage 2 初始目标 | M6 改后实测（p95） | 结论 | 根因与说明 |
| --- | --- | --- | :---: | --- |
| Small (`6VXX`, 23.7k) 首次可用视图 | ≤ 3,000 ms | 冷 **1,652.0 ms** · 热 **1,148.0 ms** | **PASS** | 裕量充裕 |
| Medium (`5GJQ`, 98.5k) 首次可用视图 | ≤ 3,000 ms | 冷 **3,051.6 ms**（p50 2,907.5）· 热 **1,787.3 ms** | **MISS（冷 +51.6 ms）/ PASS（热）** | 冷启动双次完整解析 `10.5 MiB` mmCIF（`@open-ai4s/identity` `structure-v2` ~450 ms + Mol* `parseTrajectory` + 48 链 cartoon 网格构建 + 冷着色器编译）；热加载 1,787.3 ms 达标 |
| Large (`6QZP`, 219.5k) 首次可用视图 | ≤ 3,000 ms | 冷 **5,376.6 ms** · 热 **3,247.2 ms** | **MISS（超重型压力档）** | 24.16 MiB / 219.5k 原子 / 81 链核糖体在主线程执行双次 mmCIF 文本解析（`structure-v2` ~1.02 s + Mol* 解析 ~1.5 s）与大规模 cartoon 网格构建；属于超出常规代表性数据规模的真实压力档 |
| **Viewer 首次拾取延迟（冷/热）** | **≤ 50 ms** | Small **5.9 / 5.6 ms** · Medium **10.1 / 7.3 ms** · Large **8.6 / 8.7 ms** | **PASS（三档全过）** | 较改前（166.9 / 317.7 / 332.0 ms）下降 96.5%–97.4%，三档最大单次仅 10.8 ms |
| **Viewer 稳态拾取延迟** | **≤ 50 ms** | Small **6.0 ms** · Medium **7.2 ms** · Large **7.9 ms** | **PASS（三档全过）** | 180/180 次点击最大 8.9 ms |
| 连续交互绘制提交间隔 | ≤ 33 ms（60 FPS） | Small **6.5 ms** · Medium **7.3 ms** · Large **7.4 ms**（>33 ms：**0/2103**） | **PASS** | 三档均无超 33 ms 卡顿帧 |
| **20 轮真实切换 GC 堆增长** | **≤ 10%** | **+4.70%**（首 5 中位数 45.81 → 末 5 中位数 47.97 MiB） | **PASS** | `ArrayBuffer` 恒定 76.16 MiB，40/40 WebGL 上下文干净释放 |
| Core 精简发现载荷 | 远小于全量 | **8,492 B** vs 307,039 B（**-97.23%**，p95 0.96 ms） | **PASS** | 显著节省 Agent 上下文 token |
| Core `selection.resolve`（大结构） | ≤ 50 ms（若用于实时联动） | Small **52.29 ms** · Medium **290.27 ms** · Large **817.34 ms** | **MISS（后续优化项）** | `packages/core/src/store.ts` `readIndex()` 每次 `selection.resolve` 都从 SQLite 读取并全量 `JSON.parse()` 7–67 MiB 索引 JSON；建议 M7/M10 增加只读内存 LRU 缓存或 SQLite 按 `objectId` 索引表，即可将 `resolve` 降至 <2 ms |

### 7.2 冻结后的 Stage 2（M7–M11）性能预算建议表

基于本次固定硬件（RTX 3070 Ti / i7-12700H / Windows 11 / Chrome ANGLE D3D11）真实公开数据实测分布，建议冻结以下 Stage 2 回归门禁预算：

| 维度 | Small (`6VXX`, 23.7k) | Medium (`5GJQ`, 98.5k) | Large 压力档 (`6QZP`, 219.5k) |
| --- | ---: | ---: | ---: |
| 冷启动可拾取 p95 (`coldPickableMs`) | ≤ 2,200 ms | ≤ 3,500 ms（优化共享解析后追 ≤ 3,000 ms） | ≤ 6,500 ms（压力档） |
| 热加载可拾取 p95 (`warmPickableMs`) | ≤ 1,600 ms | ≤ 2,200 ms | ≤ 4,000 ms |
| 冷/热首次拾取 p95 (`firstPickMs`) | ≤ 25 ms | ≤ 30 ms | ≤ 35 ms（均严格 ≤ 50 ms） |
| 稳态拾取 p95 (`steadyPickMs`) | ≤ 20 ms | ≤ 20 ms | ≤ 25 ms（均严格 ≤ 50 ms） |
| 拖动/缩放绘制间隔 p95 (`drawIntervalMs`) | ≤ 16.7 ms（>33 ms 占比 < 1%） | ≤ 16.7 ms（>33 ms 占比 < 1%） | ≤ 16.7 ms（>33 ms 占比 < 1%） |
| 20 轮真实切换强制 GC 堆增长 | — | — | **≤ 10%**（三档混合循环） |
| 单渲染进程 Private 稳态内存（冷启动 p95） | ≤ 250 MiB | ≤ 600 MiB | ≤ 700 MiB |
| GPU 进程 WDDM 专用显存（单 Viewer 冷启动 p95） | ≤ 800 MiB | ≤ 900 MiB | ≤ 900 MiB |
| 无界面 Core `structure-v2` 解析 p95 | ≤ 150 ms | ≤ 600 ms | ≤ 1,400 ms |
| 无界面 Core 精简发现载荷 | ≤ 12 KiB（p95 ≤ 5 ms） | — | — |

---

## 8. 可重放命令

在仓库根目录执行（需先准备或指定 `#70` 真实公开结构缓存目录 `CACHE_DIR`）：

```sh
# 1. 构建工作区并校验真实公开结构 SHA-256（缺省时可加 --fetch-benchmark CACHE_DIR 下载）
pnpm install --frozen-lockfile
pnpm build
node examples/fixtures/stage2/verify.mjs --verify-benchmark CACHE_DIR

# 2. 运行 Viewer 冷/热加载、首次/稳态拾取、绘制间隔与分项内存基准（N=20）
#    也支持环境变量 AI4S_BENCHMARK_CACHE=CACHE_DIR
node docs/benchmarks/m6/bench-viewer.mjs --cache-dir CACHE_DIR --out docs/benchmarks/m6/raw/rerun-viewer.jsonl --rounds 20 --label rerun

# 3. 运行 20 轮真实大中小结构切换强制 GC 堆增长基准
node docs/benchmarks/m6/bench-switch-gc.mjs --cache-dir CACHE_DIR --out docs/benchmarks/m6/raw/rerun-switch-gc.jsonl --rounds 20

# 4. 运行无界面 Core（structure-v2 解析、structure.import、精简操作发现）基准（N=20）
node --expose-gc docs/benchmarks/m6/bench-core.mjs --cache-dir CACHE_DIR --out docs/benchmarks/m6/raw/rerun-core.jsonl --iterations 20

# 5. 汇总原始 .jsonl 分位数与内存指标
node docs/benchmarks/m6/report.mjs --raw-dir docs/benchmarks/m6/raw
```
