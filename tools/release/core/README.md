# Open AI4S Core 1.0.0-rc.1

仓库根执行 pnpm --filter @open-ai4s/core release:candidate 输出目录绝对路径。使用 Node 24.18 及 pnpm 11.22。收到本地候选后，核对 manifest.json 的 SHA-256，在候选目录执行 pnpm run replay。安装需要可用的 npm 依赖源或本地缓存。脚本在两个独立目录分别只安装 Library 或 Server 及其声明依赖，禁用提升和安装脚本。运行时关闭全局模块搜索并清空 PATH。

## 兼容范围与重放

- contracts.tgz、core.tgz 和 server.tgz 为同版 ESM。Node 范围 ^24.18.0，内置 node:sqlite。HTTP 协议 1。catalog.json 逐项提供输入输出 JSON Schema、版本、权限、错误、类型注册和示例。服务接口见 m1-service.md。
- pnpm run migrate 既有工作区绝对路径 调用 Library 独占打开并迁移。请先保留副本。支持工作区模式 1 至 8，目标版本 8。测试将受控样例还原为 v1 和 v7 的旧表结构，核对原始字节、固定修订、回执、事件以及项目恢复。未知版本拒绝打开。
- handoff.mjs 验证库无监听、HTTP、反向接管、幂等、撤权和进程异常退出。打包测试还覆盖离线补投、两个审阅者并发决定、回滚、完整项目与分享包、损坏及拒绝路径。项目格式 1，见 m5-export.md 和 m5-import.md。任一关键检查失败会中止候选交付。
- manifest.json 绑定源码提交、发行版本、文件摘要和操作版本。report.txt 是该次独立重放的动态输出。sbom.json 使用 CycloneDX 1.5，THIRD_PARTY_NOTICES.txt 保留运行依赖许可。第一方包标为 UNLICENSED，仅供本地验收，公开分发许可尚待所有者确定。样本按 samples.json 中的 CC0-1.0 及原作者引用处理。
