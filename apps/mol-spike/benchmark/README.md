# M0 渲染基线 · 2026-12-15

[原始数据](baseline.jsonl)含环境行和 120 次加载，SHA-256 为 773d32f63562f7606c0f6edbce7f97b8fd9449cc736fea6371fa576acc397739。三档各 20 对冷、热导航。全部通过原子数、拾取、传输字节、重载定位与释放检查。正式样本中崩溃、意外 WebGL 上下文丢失与显式降级各 0 次。保留所有长尾。按最近秩计算分位，时间单位为 ms。

| 负载 | 原子位置 | 解析 p95 冷 / 热 | 完整首帧 p95 冷 / 热 | 可拾取 p95 冷 / 热 | 最慢可拾取 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 基础，1BMF | 23,481 | 128.7 / 115.7 | 1147.9 / 622.8 | 1156.6 / 630.6 | 1767.6 |
| 常规，1BMF + 1AON | 82,351 | 364.9 / 359.3 | 1389.3 / 850.2 | 1397.2 / 856.5 | 1416.6 |
| 人工压力，4 份 1AON | 235,480 | 939.1 / 914.1 | 2114.6 / 1587.3 | 2124.9 / 1596.0 | 2130.5 |

| 负载 | 绘制间隔数 / p95 | 点击反馈 p95 | 追加表面 p95 | JS 堆 / WebGL 最大快照 MiB | 整机内存采样峰值 GiB |
| --- | ---: | ---: | ---: | ---: | ---: |
| 基础 | 102 / 7.0 | 270.1 | 579.3 | 159.60 / 897.34 | 14.98 |
| 常规 | 102 / 7.1 | 31.7 | 245.2 | 165.37 / 980.94 | 14.98 |
| 人工压力 | 119 / 8.0 | 56.9 | 665.2 | 281.66 / 1436.78 | 15.19 |

冻结下一轮可比测试目标为基础冷启动到可拾取 p95 ≤3000 ms，常规交互 60 FPS 且帧间隔 p95 ≤33 ms，点击反馈 p95 ≤50 ms。基础第 1 轮和压力第 2 轮分别耗时 270.1 与 56.9 ms，超过点击预算。点击与表面各档只有 3 次，p95 等于最大值。绘制间隔超过 33 ms 共 0 次。M2 需复测已索引首屏、20 轮同一 Viewer 切换后稳定内存、后台导入、取消、降级与保存。映射联动待 M4。

## 边界与对照

Windows 11 10.0.26300，i7-12700H 14 核，31.73 GiB 可见内存，NVMe。Chrome 159.0.8154.59 无头，ANGLE D3D11 RTX 3070 Ti Laptop 8 GiB，驱动 621.47，WebGL2，1920×1080，DPR 1。Node 24.18、Mol* 5.14、Playwright 1.66、esbuild 0.27.4 压缩构建。计量期间独占项目浏览器和构建资源。

- 单一浏览器进程，每对新建上下文，第二次同地址导航复用 HTTP 缓存。通过每份 CIF 的 transferSize 核对。两次均从原始文本实际解析，系统缓存和着色器缓存可复用。首帧和可拾取均从导航开始。解析累计轨迹、模型和结构构建用时。全部结构保留所有位置，分开展示，空间填充，基础另加 cartoon。首帧等待全部表示提交、绘制和 GPU 完成，随后拾取真实可见位置。热载按来源、实例槽位和原子记录号回找冷载目标。
- 各档前三次热载等待 350 ms 再定位点击点，真实鼠标按下至选择绘制、GPU 完成并回读集合。等待 400 ms 后拖动 (160, 80) 共 30 步，滚轮 −100，再采集 300 ms。间隔来自 Mol* didDraw 回调，FPS 只描述绘制提交频率。之后为每个实例追加分辨率 2 的 Gaussian 表面并等待绘制完成。
- 整机物理内存每 100 ms 采样。每轮报告可拾取时或额外表面完成后的 JS 堆与 Mol* WebGL 资源字节快照，驱动、进程 RSS 和瞬时分配有缺口，1.5 GiB 单 Viewer 软预算待进一步核对。校准时发现显示变换导致选区引用不同及首帧后相机移动，已按原结构重映射并在交互前重新定位，校准数据单列于外部 M0/07。

## 复验与 #08 录制

将原始 mmCIF 放到仓库外 inputs 目录。[输入摘要](workloads.json)固定档案版本，更新后摘要变化时明确拒绝。2026-12-15 下载的 wwPDB 原始档案按 CC0 发布。[使用条款](https://www.rcsb.org/pages/policies)

- 1BMF v1.5，Abrahams、Leslie、Lutter、Walker。[原始档案](https://files.rcsb.org/download/1BMF.cif) · [论文](https://doi.org/10.1038/370621a0)
- 1AON v1.4，Xu、Horwich、Sigler。[原始档案](https://files.rcsb.org/download/1AON.cif) · [论文](https://doi.org/10.1038/41944)

安装稳定版 Chrome 后在仓库根运行。读取已有报告只需要 Node。第四行提供可见页面，打开打印的地址切换三档，Ctrl+C 结束。最后一行使用新输出文件名采集完整分布，录屏时可在输出路径后追加 1 进行单对演示。

~~~sh
pnpm install --frozen-lockfile
pnpm --filter @open-ai4s/mol-spike exec tsc -p benchmark
node apps/mol-spike/benchmark/report.mjs apps/mol-spike/benchmark/baseline.jsonl
node apps/mol-spike/benchmark/run.mjs ../inputs
uv run --no-project --with gemmi==0.7.5 python apps/mol-spike/benchmark/verify.py ../inputs apps/mol-spike/benchmark/baseline.jsonl
node apps/mol-spike/benchmark/run.mjs ../inputs ../new-run.jsonl
~~~
