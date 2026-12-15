# 26: 把点击结果准确投射到 A 版检查器

**What to build:** 研究人员可以点击链、残基或原子并看到明确身份，从而确认自己选中的是哪个实例。

**Blocked by:** 25 从空白网页装载并销毁只读分子视图、15 保存可独立核对的距离记录

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** pick

**Integrated commit:** cb53d40567088e42b830405ebbe615edb9072119

**阶段** M2 · INT-01 · US-26  
**验收依据** 计划 v0.5 §6–7、§11、§15 M2，Spec D06 · T2、T3  
**负责范围** Viewer 选择

## 入口与交付边界

用公开资源与操作端口，点击不同粒度、同名复制体，显示来源、版本、链和对象 ID，提供清除、聚焦与复制固定引用。

相应的计划完成条件为“同一对象和来源修订可核对”。

## Acceptance criteria

- [x] Viewer 选择与 Core 解析集合一致。
- [x] 切换表示、颜色、显隐、相机后身份保持。
- [x] 悬停和镜头拖动不创建正式修订。
- [x] 解析歧义、目标隐藏、来源已换和无权限时各有状态与恢复入口。
- [x] 复制引用能被另一授权入口读取，粘贴到其他项目要检查作用域。
- [x] 真实浏览器下按 A 版执行主要路径、失败恢复、键盘访问与卸载检查。
- [ ] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M2 Ship 票 34。

## 复验与交接

A 版选中态、隐藏态、歧义态截图和程序读回。录制两个同名对象的语义区分。

主责边界为Viewer 选择。共享布局和路由的接线由 UI 主责合入。各票以独立消费页或指定面板验证。

直接下游为 27 从检查器保存选区、标注和测量。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed 04b77a7c709121d0eb6a15ac06ac4bafe73eeccd Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 31a6ae7305949562c5d71ef4927d55772dddcc1f Browser and Core round-trip review.

2026-12-15 PM integrated 31a6ae7305949562c5d71ef4927d55772dddcc1f Reviewer fixtures. CI 49593429692. PM test:pick passed. 43 IDs per HEM copy, measurement 34.72525544902442 stable at cursor 4. Service integration #29.
