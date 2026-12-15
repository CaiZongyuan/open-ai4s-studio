# Open AI4S Studio · M2 实录

冻结提交 f5408428fbfb6e17e47d473be6a5f43209a71f50，2026-12-16，关联 [#34](https://github.com/CaiZongyuan/open-ai4s-studio/issues/34)。自动化验收在工作台复制了选区 A 的固定引用，随即改选 B 并关闭浏览器。重启后，命令行、断网 Viewer 和外部助手一致找回了 A。两份选区各有 43 个位置，交集为零。

[播放 M2.mp4](M2.mp4) · [同步字幕](zh.srt) · [中文旁白](zh.wav) · [逐句脚本](edit.json) · [章节与镜头](index.json)

主片长 08:08.600，1920×1080，30 fps，H.264 和 AAC，含内封章节与烧录中文字幕。旁白由 Sambert 16 号 sambert-zhichu-v1 合成，独立音轨为 16 kHz 单声道 WAV。原始操作按真实时序录制，剪辑选取操作片段，并用同次实录的关键帧延长阅读时间。顶部列出章节、镜头、票号及提交短码，底部是逐句字幕。以下证据目录名对应本地原始归档。

| 时间 | 章节和核对方法 | 关联原始记录 |
| --- | --- | --- |
| 00:00.000–01:18.600 | 从空项目导入，核对损坏输入拒绝、资源树、相机与同源双视角 | #25、#26、#30，studio/desktop.png、studio/compare.png、studio/rejected.png |
| 01:18.600–02:33.200 | 保存 HEM 143、标注与距离。测量值为 2.268350502016827 Å，场景修订 1 同时保留选区、标注与测量引用 | #15、#27、#28、#33，handoff/snapshot.json、handoff/measurement.png |
| 02:33.200–03:33.000 | 发出 A 后改选 HEM 147。原浏览器与服务在第 32.114 秒关闭，第 32.132 秒由只读服务接管 | #31、#33，handoff/pin.json、handoff/timeline.jsonl、handoff/selected-B.png |
| 03:33.000–04:46.000 | 独立 CLI 回读并复核 Claude Code 实际工具记录。引用 918bc509-2ddd-46a5-9f11-071483bc52a6，修订 1，操作符 1 | #22、#33，selection/session.jsonl、handoff/agent.json、agent/session.jsonl |
| 04:46.000–06:36.400 | 工作区错误、未授权项目、修订缺失分别拒绝，原授权项目重新读取通过。断网 Viewer 复核 43 个对象。另一个场景测试冷读 B 链 1,123 个位置。历史测试保留冲突草稿并恢复 v1 为 v4 | #28、#31、#33，rejections/session.jsonl、handoff/offline.html、mvs/1.json、mvs/2.json、studio/history.json |
| 06:36.400–08:08.600 | 比较加载、点击、切换与内存范围。窄屏 Esc 返回焦点。手工效率缺少真人样本 | #01、#30、#32、#33，packages/molecular-viewer/test/baseline、studio/mobile.png、timeline/session.jsonl |

## 可复核的结果

- CLI 检查来源 SHA-256 为 4d7b3ff09044c5d0a55f7adbfcfac71b0e33cbedd6c63896ecac5d865a05c434。选区 A 对象摘要为 0d3c8d434a3fc2497eb9571f1ddb13f749f1ec69bf6b000e282eba9d4168cc58。选区 B 对象摘要为 29a1d2d14b7c7487728252be23123a9ab60ca73258817010110670fb8055e1ed。
- Claude Code 运行 node read.mjs，依次调用 sci-artifact workspace inspect 和 selection get。实录展示已核验的调用回执。助手耗时 17.219 秒，从选中至外部确认 54.816 秒，含初始化的完整运行 61.684 秒。冻结提交下 A3 自动化复验 1/1 成功，人工重建 0。此前开发调试阶段登录配置导致两次失败，重试通过，相关时段留在 M2/33/run1/timeline.jsonl。真人观察样本为零，人工耗时与节省量缺测。
- 工作台历史用另一独立测试项目复验。恢复 v1 为 v4 的回执为 19ca0a88-9211-428f-a214-ac1b7959cc08。MVS 场景 2061d927-f31b-453a-902a-b3bacf39b3c7 的两份修订独立重启后均恢复成功。
- 性能数字来自冻结提交中的 #32 保存数据，片中终端重新计算分位。120 次加载核对通过。基础与压力点击 p95 为 265.0 和 55.7 ms，均超过 50 ms 目标。每档只有三次点击。20 轮切换，首尾各五轮 JS 堆中位数增长 6.85%。M4 复测序列和结构比较联动，M5 复查完整工作台降级与资源预算。

## 复验入口

在上述冻结提交按 apps/studio/handoff/README.md、apps/studio/README.md 和 apps/studio/scene/README.md 构建。分别执行 node apps/studio/handoff/run.mjs、pnpm --filter @open-ai4s/studio test 和 pnpm --filter @open-ai4s/molecular-viewer test:scene，参数为各自的新输出目录。node packages/molecular-viewer/test/baseline/report.mjs 复算性能数据。新运行生成独立的项目、标识和回执，录像和摘要绑定本次运行。

制作记录包含 31 个镜头、101 句同步字幕。复验程序逐条检查时间单调、不重叠和有效音频，末句结束于 08:07.713。主片 SHA-256 为 d3d341578c380ad3a6f648ab2f59e61485aab80ffe620d6e6bcc5dedf7ebd3a7。

