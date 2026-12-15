# M0 · #3 双入口安装复验

在检出目录使用 Node 24.18.0 LTS 和 pnpm 11.22.0。CI 与 Ship 08 从以下命令开始。

```sh
pnpm install --frozen-lockfile
pnpm test:packages
```

检查输出中的两个 tarball 摘要、两个独立的安装锁清单和最后的清理记录。消费者位于系统临时目录，分别只声明一个本地包。服务将声明的匹配版本 Core 解析到刚打好的 tarball。禁用提升、自动补 peer 和安装脚本。两个入口运行时清空 PATH，关闭 Node 全局搜索。TypeScript 编译器从工程调用，在消费者目录按 NodeNext 严格检查实际安装的声明。

2026-12-15 Windows x64 实测与预期一致。库包 798 字节，服务包 1098 字节。库通过 createCore({ workspace }) 打开并关闭，监听调用计数为零。独立进程运行 ai4s-server <workspace>，打印动态回环地址。外部请求 GET /v1/health 得到 200、版本 0.0.1-m0.0、协议范围 1 至 1。保持服务运行时库返回 WORKSPACE_BUSY。测试端断开 IPC 后服务正常退出，库重新接管。手动运行可按 Ctrl+C 关闭。两个包的类型和导入都成功，逐一移除消费者副本的公开声明后均出现带包名的 TS7016。测试退出时删除两份安装、归档和临时工作区。录制时以集成版的实际端口、大小和摘要为准。

## 依赖与退出路径

下表体积按 npm view 对应版本的 dist.unpackedSize 统计，单位为字节。依赖完整性见根 pnpm-lock.yaml。

| 包 | 许可 | 体积 | 用途与替换边界 |
| --- | --- | ---: | --- |
| hono 5.0.3 | MIT | 716602 | 服务 HTTP 路由。可换用 node:http，保留公开响应和状态码 |
| @hono/node-server 2.1.12 | MIT | 143312 | 将 Node 请求接入 Hono 5，替换时与服务路由一起验证启停和端口释放 |
| typescript 6.0.3 | Apache-2.0 | 24346827 | 开发用编译器，升级时重跑声明消费与反例 |
| @types/node 24.19.5 | MIT | 2615177 | 开发用 Node 24 声明，随运行时迁移 |
| undici-types 7.24.6 | MIT | 116546 | Node 声明的传递依赖，随上游移除 |

Core 仅使用 Node 自带的 node:sqlite，实测 SQLite 3.53.1，SQLite 为公有领域，随 Node 二进制分发，增加的 npm 驱动体积为零。独立锁文件的 BEGIN IMMEDIATE 在两种入口间共用，数据提交可单独实现。更换驱动前需在本地文件系统复测进程争用、关闭接管和旧工作区恢复。当前实测覆盖 Windows x64 上的正常启停与争用。Linux 由 CI 验证，其他平台待测。项目数据持久化、异常退出恢复和操作发现分别由后续 #10、#11、#12 验收。
