# Open AI4S Studio 1.0.0-rc.1 联合验收

在仓库执行 node tools/release/suite/build.mjs M5_DIR NEW_DIR，输入目录包含 61、62、63、65 的 pm-integrated、64/26711fa、60/pm-review/metrics.csv 与 prior-videos.json。将整个输出目录复制到另一环境。先向交付方核对 manifest.json 的 SHA-256，然后进入候选目录运行 node verify.mjs 核对发行物、协议、SBOM、能力、归档解析器与六种受控失败。每个目录的 README.md 给出独立安装方式。第一方 UNLICENSED，公开分发许可和正式 v1.0 验收待定。

首次联合重放中，慢加载的 iframe 在 400 毫秒授权到期后停留在等待界面。原版本保存在 64/pm-integrated，清单内 #64 的 CI 49679100032 对应该版本。修复版 26711fa 增加延迟加载与正常到期测试，在 64/evidence/report.txt 中核对授权到期前后的两条路径。

使用 Node 24.18、pnpm 11.22、uv、Python 3.13、Chrome、tar。首次需要第三方依赖源或缓存，预先用 pnpm 在空目录安装 playwright@1.66.0 和配套录像工具（pnpm exec playwright install ffmpeg）。在候选目录执行 pnpm run replay 新报告目录绝对路径。此过程创建独立临时环境，检查离线最小宿主、外部 SDK 导入、Studio 打开、复制完整包和恢复同一引用。transfer.json 记录两个工作区的身份、固定修订和包摘要，当前机的两个目录用于联合回归。跨机证据见 manifest.json 中 #56 对应的 GitHub Actions 49659825014，两个 Linux 运行器完成传递与离线回读。

## 计划 §15 M5 与附录 A.2

独立复核时向交付方核对 report.json 的 SHA-256，执行 node verify.mjs 报告目录绝对路径。检查每条路线的结论和证据摘要，以及新旧工作区和项目的身份。signoff.json 供参与者后续填写，单独保留。

| 责任票 | 复核入口 | 判据 |
| --- | --- | --- |
| #61 | 61.log、61/catalog.json | Library 和 Service 独立安装，协议 1、51 项操作、迁移、双向接管、权限与协作、完整及分享包 |
| #62 | 62.log | TS SDK、Python、CLI 读取同一修订，错误协议零写入 |
| #63 | 63.log、viewer.png、63/example | 离线恢复 1123 个位置，卸载，核对原切换和释放记录 |
| #64 | 64.log、studio | A/B/C 联动、失败恢复、迁入评论、iframe 编辑与回执 |
| #65、#58 | 65.log、65/compatibility.json、docs/research/m5-harnesses.md | 本地 Skill 重放，Claude Code 与 Codex runtime 历史记录各含采纳与拒绝、43 个位置和自动审阅。参与者 0，独立 codex exec 未验收 |
| #59 | benchmarks/m5/README.md | 原始 120 次加载，基础和压力档点击超标，峰值计量有限 |
| #60 | docs/research/m5-handoff-benchmark.md、metrics.csv | 9 次自动运行。人工计时、重复劳动与解释质量待复核 |
| #66 | 66.log、transfer.json、report.json | 外部工程到 Studio 再迁入副本，原引用一致，错误修订拒绝 |

report.json 分别记录独立 Core 和联合技术结果。manifest.json 记录各版集成提交、候选摘要、独立报告与 CI。prior-videos.json 收录前五阶段视频及章节。每次变更回到责任票修复，再重跑消费者。Core 影响 #62、#64、#65，SDK 影响 #64、#65，Viewer 影响 #64。更新固定摘要后重新组装并执行完整联合重放。

研究人员在新环境按表走查，手动完成三例、两套宿主和跨机回读，记录可用性障碍和科学解释局限。将 signoff.json 中对应任务的审阅者、实际角色、日期、证据、结果和限制填入报告目录。参与者签核、授权和正式发布由负责人独立确认。
