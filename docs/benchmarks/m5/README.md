# M5 · 渲染、联动和恢复复测

2026-12-16 在预注册提交 840ab63 上复测。应用版本 612a098。环境与[登记方法](protocol.md)、[M0 原始负载](../../../apps/mol-spike/benchmark/README.md)和 [M2 切换测试](../../../packages/molecular-viewer/test/baseline/README.md)一致。Chrome 159.0.8154.59、Windows 11 10.0.26300、i7-12700H、31.73 GiB、RTX 3070 Ti Laptop 8 GiB、驱动 621.47、D3D11 WebGL2、Node 24.18、Mol* 5.14。渲染与切换 1920×1080，完整 Studio 1440×900，DPR 1。

![三个阶段的冷、热、点击分布和回收后堆内存](chart.png)

## 固定轨迹

[120 次加载](render.jsonl)每档 20 对冷、热导航均通过对象数、拾取、原始摘要、可用性及卸载检查。独立 Gemmi 复核 120/120。各档失败 0/40，交互轨迹失败 0/3。实际文件为 1BMF 与 1AON，压力档为四份 1AON 人工排列。沿用首帧至 GPU 完成、可拾取至成功定位原始记录、冷热分组与 HTTP 缓存核对。时间单位为毫秒，分位数采用最近秩。

| 档位 | 位置数 | 首帧 p95 冷 / 热 | 可拾取 p95 冷 / 热 | 点击 p95 | 绘制间隔 p95 | 表面追加 p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 基础 | 23,481 | 1210.0 / 668.4 | 1237.8 / 697.5 | 267.8 | 8.7 | 607.5 |
| 常规 | 82,351 | 1468.1 / 885.5 | 1491.0 / 894.4 | 38.0 | 6.8 | 260.7 |
| 人工压力 | 235,480 | 2288.8 / 1728.9 | 2298.7 / 1752.0 | 63.7 | 10.0 | 696.0 |

- 三次点击的 p95 等于最大值。基础第 1 轮 267.8，压力第 1、2 轮分别 63.7、56.8，合计 3/9 超过 50。首轮最大偏差 217.8。Viewer 性能负责人保留首次拾取和压力延迟待优化。M0、M2、M5 在同一渲染脚本下分别计量，各轮差异不能直接归因于应用改动。
- 绘制间隔超过 33 ms 共 0/335。常规约 166 次绘制提交/秒，显示器实际呈现帧率未测。整机每 100 ms 已用物理内存采样峰值为 17.64 GiB。JS 堆和 WebGL 资源最大快照分别为 281.36 和 1436.78 MiB。单 Viewer 进程与驱动实际峰值未完整计量，1.5 GiB 软预算仍需按部署环境核对。
- [离线切换](switch.jsonl)20 轮均成功。首末五轮强制 GC 后 JS 堆中位数 39.25 → 42.01 MiB，增长 7.05%，低于 10%。后台 10 次完成、10 次取消。20 条标注按原锚点重新打开，持久化 p95 15.85。一次主动丢失上下文后，宿主重载、暂停表面并恢复原实例记录及全部 235,480 个位置。
- Studio 案例 [A](A.json)、[B](B.json)、[C](C.json) 各保存并重开一次，失败 0/3。基于 #53 的 1HHO、显式显示记录和人工缺口，键盘与鼠标交替输入到已核对界面状态更新。B 序列和 C 表格各 20 次，p95 分别为 25 和 31，均低于 100。A 为一次功能验证。超大档案经渲染宿主加载，完整编辑与固定引用使用 Core 支持的 1HHO 和 1AKE。

## 压力演示与宿主开销

[演示证据](proof.json)中两份画面同时驻留于 Chrome。测试宿主保持 235,480 个位置及四份表面，按键触发真实导入，并在校验首块后调用 Core 取消。任务在 65,536 / 426,810 字节停止。新 SDK 连接从游标 7 补取第 8–10 条事件。Studio 继续定位证据表 row-B，提交第 11 条标注事件，回执 f6ce6f1f-e587-4f2c-9281-5587f932b672。关闭并重开后内容及原对象一致。两次演示都完成取消和保存核对。首次在退出时重复关闭服务报 ERR_SERVER_NOT_RUNNING，修正清理后第二次正常结束。该演示的进程退出失败率 1/2，独立于正式轨迹。

[#58 时间线摘录](hosts.json)按原始时钟相减，单位 ms。Claude Code 两轮确认至提交 12723、11040，冻结至自动化决定 33820、31921。Codex 运行时分别为 12999、9202 和 22770、18892。包含传输和宿主调度。两条路径均为浏览器自动化决定，真人参与 0 次，缺实际费用、token 与人工效率数据。

## 复验

按 M0 清单下载原件。下列 INPUTS、RENDER、SWITCH、CASES 和 DEMO 使用绝对路径，输出均选新路径。#67 可先展示压力宿主的取消进度，再切回完整 Studio 的证据行和标注回执。

~~~sh
pnpm install --frozen-lockfile
pnpm --filter @open-ai4s/studio... build
node apps/mol-spike/benchmark/run.mjs INPUTS RENDER.jsonl 20
uv run --no-project --with gemmi==0.7.5 python apps/mol-spike/benchmark/verify.py INPUTS RENDER.jsonl
node apps/mol-spike/benchmark/report.mjs RENDER.jsonl
pnpm --filter @open-ai4s/molecular-viewer exec node test/budgets.mjs INPUTS SWITCH.jsonl
pnpm --filter @open-ai4s/studio test:cases CASES
pnpm --filter @open-ai4s/studio exec node pressure-test.mjs INPUTS DEMO
uv run --no-project --with matplotlib==3.11.2 python docs/benchmarks/m5/chart.py
~~~

chart.py 从仓库保留的原始分布重新生成对照图。演示使用测试宿主注入的取消按钮，浏览器录像和清理失败日志保存在交付目录 M5/59。
