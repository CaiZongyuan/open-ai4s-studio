# 32: 复测切换、后台导入和资源回收

**What to build:** Viewer 使用者可以在常规负载下保持选择和保存响应，从而切换研究对象时能持续工作。

**Blocked by:** 07 测出可比较的渲染与资源基线、29 从第三方项目真正读写同一份产物、28 从 MVS 和 Studio 往返同一场景

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** viewer-budgets

**Integrated commit:** 4f65223ac6d8d71961b64063df6a9346967b9cdf

**阶段** M2 · PERF-02 · US-32  
**验收依据** 计划 v0.5 §11、§14、§15 M2，Spec D06、D11 · T2、T4  
**负责范围** 交互性能

## 入口与交付边界

用最小宿主与 M0 冻结样例复测启动、旋转、选择、保存、后台导入、20 轮切换和卸载。保留表示模式、视口及缓存状态。

相应的计划完成条件为“记录固定轨迹分位数与降级”。

## Acceptance criteria

- [x] 以相同原始样本比较 p95 与内存首末窗口。
- [x] 检查断网、取消和回收后原对象及保存结果，M4 联动项目单列待测。
- [x] 在压力档检查明确降级、上下文丢失与恢复。
- [x] 任何静默漏对象、错误保存或崩溃均列阻塞，偏离预算需记差异和责任人。
- [x] 按冻结环境复测原案例，保留失败分母、原始时间线及可重复入口。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M2 Ship 票 34。

## 复验与交接

分位数表、原始时间线、环境与样本摘要。录像对准可交互第一帧和末轮资源曲线。

主责边界为交互性能。使用固定硬件和独立缓存，复现集成候选后再录制，避免其他压力任务并跑。

直接下游为 33 改选并关闭浏览器后仍能通过 CLI 读回选区 A、59 验证完整场景在压力条件下仍可继续检查和保存、60 比较 GUI、普通文件脚本和语义交接、63 让空白前端项目离线使用浏览器包。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed 50d1b4f9adc9ad564af750d9720ef9f52967645c Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 509b20296348be43345aef940807f6f732d54e38 M0 workloads and offline Viewer switching.

2026-12-15 PM integrated 509b20296348be43345aef940807f6f732d54e38 PM independent Gemmi 120/120 and percentile recomputation. CI 49624561706. 20 notes restored, 6.85% heap change, basic/stress click p95 exceed 50ms; perf follow-up #59.
