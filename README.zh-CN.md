<h1 align="center">Open AI4S Studio</h1>

<p align="center">
  <strong>在三维视图里选中一组原子，让脚本和 Agent 找回同一批对象。</strong>
</p>

<p align="center">
  <a href="README.md">English</a> · <strong>简体中文</strong>
</p>

<p align="center">
  <a href="https://github.com/CaiZongyuan/open-ai4s-studio/actions/workflows/packages.yml"><img src="https://github.com/CaiZongyuan/open-ai4s-studio/actions/workflows/packages.yml/badge.svg?branch=main" alt="Core 包检查"></a>
  <a href="tools/release/suite/README.md"><img src="https://img.shields.io/badge/RC-1.0.0--rc.1-5558e8" alt="1.0.0-rc.1"></a>
  <a href="package.json"><img src="https://img.shields.io/badge/Node.js-24.18%2B-087f72?logo=nodedotjs&logoColor=white" alt="Node.js 24.18+"></a>
</p>

<p align="center">
  <a href="#快速开始">快速开始</a> ·
  <a href="https://github.com/CaiZongyuan/open-ai4s-studio/issues/34#issuecomment-7749017866">▶ 观看工作台演示</a> ·
  <a href="#开发者指南">开发者指南</a> ·
  <a href="#六阶段实录">六阶段实录</a>
</p>

[![工作台左侧选中 HEM 143，中央展示 1HHO 三维结构，右侧检查器显示 43 个原子位置，下方为序列轨道](docs/references/workbench.png)](https://github.com/CaiZongyuan/open-ai4s-studio/issues/34#issuecomment-7749017866)

Open AI4S Studio 是一款在本地运行的分子结构与科研结果工作台。你可以保存选区、添加标注、测量距离，也可以重新打开场景，回到当时的数据版本和观察视角。

**两个选区都有 43 个原子位置，怎么确认交给别人的是哪一个？** 在随附的 1HHO 样例里，HEM 143 和 HEM 147 的位置数相同，交集却为空。保存选区时，Studio 会记录结构修订、装配实例和对象 ID。即使你随后改选 HEM 147，接收者仍能用原引用找回 HEM 143。

## 快速开始

准备 **Node.js 24.x（至少 24.18）**、**pnpm 11.22.0** 和支持 WebGL2 的浏览器。

```sh
git clone https://github.com/CaiZongyuan/open-ai4s-studio.git
cd open-ai4s-studio
pnpm install --frozen-lockfile
pnpm --filter @open-ai4s/studio... --filter @open-ai4s/cli... build
node apps/studio/server.mjs ../ai4s-demo
```

打开终端打印的本地地址。工作区保存在仓库同级的 `../ai4s-demo` 目录。下次启动时使用同一路径即可继续之前的项目。

### 在网页里保存选区，从命令行找回

1. 点击 **载入 1HHO 示例**，在左侧第一个结构实例下选择 **HEM 143**。右侧检查器应显示 **43** 个原子位置。
2. 点击 **保存选区**，命名为 `heme-A`，点击 **提交**。
3. 按 <kbd>Ctrl</kbd> + <kbd>K</kbd> 搜索 `heme-A`，按 <kbd>Enter</kbd> 打开，点击 **复制产物引用**。
4. 按 <kbd>Esc</kbd> 退出搜索，改选 **HEM 147**。另开一个终端，进入仓库根目录，用刚复制的引用读取原选区。

先核对第一条命令返回的 `output.workspaceId` 与引用里的 `workspaceId` 是否一致。再把第二条命令里的 `PROJECT_ID`、`SELECTION_ID` 和 `REVISION` 依次替换成引用里的 `projectId`、`ref.id` 和 `ref.revision`。

```sh
node apps/cli/dist/main.js workspace inspect --workspace ../ai4s-demo --json
node apps/cli/dist/main.js selection get --workspace ../ai4s-demo --project PROJECT_ID --id SELECTION_ID --revision REVISION --json
```

返回的 `output.anchor.objectIds` 包含最初选中的 43 个位置。想逐个核对对象 ID，可以按[跨入口交接示例](apps/studio/handoff/README.md)复验。

> [!NOTE]
> 当前 `archive-v1` 读取器按文件摘要核验三份随附原件，分别为 `1HHO.cif`、`1HHO.pdb` 和 `1AKE.cif`。详见[输入支持范围](packages/identity/README.md)和[数据来源与许可](examples/fixtures/README.md)。

## 工作台功能

| 任务 | 可以核对什么 |
| --- | --- |
| [联动二维图和三维结构](docs/research/m4-chemistry.md) | 在任一视图选择有明确对应关系的位置。遇到缺口或歧义时，检查器会显示原因。 |
| [对照结构](docs/research/m4-compare-view.md) | 并排查看两份修订，从序列轨道定位到三维结构，重新打开已保存的布局。 |
| [追溯结果与证据](docs/research/m4-cases.md) | 按来源筛选或重排结果表，仍能通过原行 ID 核对数值、单位和出处。 |
| [审阅 Agent 提议](docs/research/m3-review-ui.md) | 发问时固定当前选区。具备审阅权限的用户可以核对差异，采纳或拒绝提议。 |

## 开发者指南

Core 可以作为进程内库嵌入 Node.js 应用，也可以作为本地 HTTP 服务运行。两个入口共用操作定义和修订历史，同一工作区在同一时刻只有一个写入者。[了解工作区接管机制](docs/adr/0003-core-library-and-service.md)

| 目标 | 接入文档 |
| --- | --- |
| 在应用内运行 Core | [开发者预览](examples/core-preview/README.md) · [HTTP 与事件](docs/research/m1-service.md) · [操作契约](packages/contracts/README.md) |
| 从其他工具读写数据 | [TypeScript SDK](packages/sdk/README.md) · [Python SDK](python/sdk/README.md) · [命令行](apps/cli/README.md) |
| 嵌入界面 | [分子 Viewer](packages/molecular-viewer/README.md) · [DOM 与 React 示例](apps/embed/README.md) · [Studio iframe](apps/studio/iframe/README.md) |
| 接入 Agent | [安装 Skill](integrations/skills/scientific-artifacts/README.md) · [已验证宿主](docs/research/m5-harnesses.md) |
| 离线迁移项目 | [完整导出与成果分享](docs/research/m5-export.md) · [恢复项目副本](docs/research/m5-import.md) |

## 仓库结构

| 目录 | 内容 |
| --- | --- |
| [apps](apps) · [packages](packages) | 工作台、命令行、服务端和共享库 |
| [python](python) · [integrations](integrations) | Python SDK 和智能体集成 |
| [examples](examples) | Core 示例和[经过校验的样例原件](examples/fixtures/README.md) |
| [docs](docs) | [项目票据](docs/project/breakdown.md)、架构决策和[基准测试结果](docs/benchmarks/m5/README.md) |
| [tools](tools) | [跨包测试](tools/tests/packages)和[发行脚本](tools/release) |

在仓库根目录运行 `pnpm test:packages`。临时文件放在 `.scratch/`，本地构建产物放在 `artifacts/`，Git 会忽略这两个目录。

## 六阶段实录

每个 GitHub Issue 都附有实际操作录屏、中文旁白、同步字幕和章节索引。

| 阶段 | 演示内容 | 时长 |
| --- | --- | ---: |
| [M0 · #8](https://github.com/CaiZongyuan/open-ai4s-studio/issues/8#issuecomment-7740142301) | 公开样例、对象身份与渲染基线 | 4:30 |
| [M1 · #24](https://github.com/CaiZongyuan/open-ai4s-studio/issues/24#issuecomment-7746359840) | 安装 Core，在库和服务之间交接工作区 | 5:57 |
| [M2 · #34](https://github.com/CaiZongyuan/open-ai4s-studio/issues/34#issuecomment-7749017866) | 保存选区，关闭工作台后从 CLI 找回 | 8:09 |
| [M3 · #44](https://github.com/CaiZongyuan/open-ai4s-studio/issues/44#issuecomment-7752280950) | 审阅 Agent 提议，处理版本冲突 | 7:30 |
| [M4 · #54](https://github.com/CaiZongyuan/open-ai4s-studio/issues/54#issuecomment-7751296747) | 用三组案例核对映射、证据与 Python 回读 | 7:09 |
| [M5 · #67](https://github.com/CaiZongyuan/open-ai4s-studio/issues/67#issuecomment-7755467337) | 核验发行候选，离线恢复项目 | 8:32 |

## 版本状态

**1.0.0-rc.1** 为本地发行候选，六条自动化技术路径均已通过。研究人员走查签核与公开分发许可仍待确认，第一方包目前标记为 `UNLICENSED`。[联合复验](tools/release/suite/README.md) · [性能实测](docs/benchmarks/m5/README.md) · [项目路线图](docs/plan.md)
