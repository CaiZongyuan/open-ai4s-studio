# 06: 验证清缓存后场景能离线复现

**What to build:** 研究人员可以带走同一视角和显示属性，从而知道哪些视觉状态可以可靠恢复。

**Blocked by:** 05 验证网页选中与领域定位的双向一致性

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** mvs-spike

**Integrated commit:** e001619d9b482cda765776936a4eff7e29a42079

**阶段** M0 · MVS-01 · US-06  
**验收依据** 计划 v0.5 §6、§13.1、§14.1–14.2，Spec D03、D06 · T2、T4  
**负责范围** 场景验证

## 入口与交付边界

用固定的本地结构、选区、表示、颜色、标签与相机建立 MVS 样例。分别从外部描述和最小页面尝试导入与保存。

相应的计划完成条件为“支持子集与不可逆状态记录”。

## Acceptance criteria

- [x] 清空应用缓存并断网重开，逐项核对资源、选区、相机和支持的表示。
- [x] 给出可往返、仅预览与拒绝三类字段。
- [x] 未授权外链不能取数。
- [x] 无法表达的临时状态必须列出，损坏或缺少资产时说明丢失的内容和可恢复部分。
- [x] 最小网页和独立对照同时保留，重载前后核对语义目标及清理结果。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M0 Ship 票 08。

## 复验与交接

双向清单、冷缓存回读录屏和网络记录。示范一项受支持属性和一项明确限制。

主责边界为场景验证。使用只读样本副本和独立浏览器环境，性能计量时独占指定设备。

直接下游为 08 实录可核验的范围和第一条失败路径、28 从 MVS 和 Studio 往返同一场景。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed 069e39096b5726fe590cd28bfde4790f34077185 Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review f6c62d8cb758b4bf744c6f88d5272a04551d2d69 Independent offline browser checks.

2026-12-15 PM integrated f6c62d8cb758b4bf744c6f88d5272a04551d2d69 PM independent review and replay on e001619. CI 49568034506. Browser pick and cold scene tests passed including 1123 IDs, camera and 4 refusal cases.
