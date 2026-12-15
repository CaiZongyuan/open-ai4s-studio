# 48: 在只读二维图和三维视图间核对同一对象

**What to build:** 研究人员可以通过显式对应查看二维成分及其位置，从而避免原子顺序变化造成误选。

**Blocked by:** 46 复查两个已有结构间的对照记录、27 从检查器保存选区、标注和测量

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** chemistry

**Integrated commit:** 5b2411b4ac3b22bc3df6aa17cfcae21cc47631e3

**阶段** M4 · CHEM-01 · US-48  
**验收依据** 计划 v0.5 §7.2、§10.2、§11，Spec D06、D09 · T2、T4  
**负责范围** A 版化学面板

## 入口与交付边界

接入已验证的只读化学表示，面板按需加载，离线查看已有资源。对照原始文件和不同排序的同一映射。

相应的计划完成条件为“资源释放，缺失映射时各面板独立展示”。

## Acceptance criteria

- [x] 映射明确时两端选择一致，检查器展示成分、来源和固定版本。
- [x] 卸载后释放 WASM 对象、资源与订阅，重开可用。
- [x] 无明确映射时保留只读图并显示原因。
- [x] 资源不可用时原三维与选区保持可操作，不根据名称或数组位置自动对应。
- [x] 桌面键盘与鼠标双向往返，再核对失败或缺口状态和切换后的回收。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M4 Ship 票 54。

## 复验与交接

冷缓存离线截图、显式映射核对、反例和切换释放记录。展示无对应时的提示。

主责边界为A 版化学面板。各面板独立提供消费样例。共享联动和事件去重由 PM 指定整合人。

直接下游为 53 在 A 版工作台完成三类科研场景。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed 7e746dba3a8bc10ff21cde6249c23fd10fc28aca Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 141c1608f14a92382305f2da94b3b129b53ef341 Browser 2D and 3D supplied record checks.

2026-12-15 PM integrated 141c1608f14a92382305f2da94b3b129b53ef341 Reviewer fixtures. CI 49645302010. PM rechecked both Studio sequence and chemistry scripts. Explicit unique mappings, error and remount verified.
