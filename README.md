# Open AI4S Studio · M4 实录

冻结提交 f9111e24dd9fdf5c520948e29be1a5e7b56a9a6a，关联 #54。三种资料组合沿用 A 版工作台。每个案例均从原始输入开始，保存标注和场景，关闭原服务和页面，再用新服务与全新浏览器上下文复查固定修订。

[播放 M4.mp4](M4.mp4) · [逐句字幕](zh.srt) · [旁白音轨](zh.wav) · [讲稿和剪辑表](edit.json) · [章节与镜头索引](index.json)

视频 07:09.400，1920×1080，30 fps，H.264 和 AAC，内封五个章节。独立中文旁白使用 Sambert 16 号 sambert-zhichu-v1，16 kHz 单声道 WAV。26 个镜头使用本次终端输出、浏览器实录与同次录屏关键帧。操作片段保留真实时序，讲解时定帧或放大局部，测量以原始输入事件时间为准。

| 章节时间 | 操作与验收 | 本地证据与票号 |
| --- | --- | --- |
| 00:00.000–01:30.800 | 构建 Python wheel，在独立 uv 环境离线安装，导入、重试、CLI 回读、撤权拒绝 | #50–52，python/table.json、python/readback.json、python/session.jsonl、receipt/session.jsonl |
| 01:30.800–02:52.000 | HEM 143 的二维与三维对应，五行中四行具备唯一映射，ND 保留缺口 | #45、#48、#53，cases/A-initial、cases/A-gap.png、cases/A.json |
| 02:52.000–04:12.000 | 同一公开条目的两种格式，序列与对照联动，保留缺口和显示变换 | #46、#47、#49、#53，cases/B-initial、cases/B-gap.png、cases/B.json |
| 04:12.000–05:32.400 | 证据表核对来源、未知字段及适用范围。按数据库筛选后，按行 ID 倒序，保留 row-B | #50、#51、#53，cases/C-initial、cases/C-gap.png、cases/C.json |
| 05:32.400–07:09.400 | 三次冷恢复，回读场景、标注和固定对象，按原始采样计算延迟分布 | #53，cases 下三个 reopen 目录、casesummary/session.jsonl、latency/session.jsonl |

## 独立核验

- Python 3.13.14，uv 0.11.28，open-ai4s 0.0.1a4。结果 f02a77a7-6dcb-4099-ac7e-ffd9f4d3e73a 修订 1，提交回执 4c3abdd0-c276-48a5-92d6-5679db85ea4c，事件序号 5。原表 SHA-256 为 1e4bfc535551ab7ea7fad284386913a33d4c3b3fd6b85331dfa9da7589cde3a1。原始字符串 002.10 和未知状态在 Python 与命令行回读中保留。
- A、B、C 的 mmCIF 来源均为 1HHO，SHA-256 为 4d7b3ff09044c5d0a55f7adbfcfac71b0e33cbedd6c63896ecac5d865a05c434。B 的 PDB 输入摘要为 f2d60a04ac027f55f20295790197fa31b290fe8ddaca6c1287ce373fcb040ed1。三份场景各自的标注、映射、对象编号及重开结果见 index.json 的 cases。档案来源、作者、版本和 CC0 条款见仓库 fixtures/manifest.json。样例的二维布局、缺口和未知字段用于检验显示行为。
- 计时涵盖输入、Core 解析、Viewer 对象回读及界面状态事件。A 单次 24.9 ms。B 和 C 各交替测量鼠标与键盘共 20 次。B 中位数 18.1 ms，p95 为 27.6 ms。C 中位数 17.5 ms，p95 为 20.8 ms。完整屏幕出帧和大型数据集另计。

## 从冻结源码复验

安装依赖并构建 Studio、CLI，在本机 Chrome 运行 pnpm --filter @open-ai4s/studio test:cases，后接新的绝对目录。另建空目录运行 node python/sdk/test/installed.mjs 并传入该目录。逐镜头原片、截取位置与来源票见 index.json 和 edit.json。本机运行会生成独立业务标识。此次主片 SHA-256 为 71a5297aa71169670686d4f32b2ee860251ce73fed8e3f8f41c440128f10b50e。
