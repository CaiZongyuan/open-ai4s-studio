# Studio 1.0.0-rc.1

在空目录展开 studio.tgz，用 Node 24.18.x 执行 node server.mjs WORKSPACE，在 Chrome 打开终端打印的本机地址。运行依赖和案例已随包提供。使用 --read-only 进行只读回看。嵌入方式见 iframe/README.md。

在仓库运行 pnpm --filter @open-ai4s/studio release:candidate CORE_DIR CLIENTS_DIR VIEWER_DIR NEW_DIR。前三个目录分别来自 #61、#62、#63 的同版候选，最后一个目录必须全新。使用 pnpm 11.22.0、tar、Chrome 和本地已缓存的锁定依赖与 Playwright 1.66.0 及其录像工具。

进入 NEW_DIR 执行 pnpm run replay 新证据目录。重放先核对文件摘要、运行版本、SBOM 依赖和协议 1，再解压到独立临时目录。页面使用全新上下文并禁用 HTTP 缓存与服务工作线程，外部 HTTP 请求会被拦截并导致失败。测试范围为本机回环 HTTP、Chrome 与桌面和窄屏视口。

检查 evidence/report.txt、截图和 WebM。restore 使用真实 Core 导出的完整包与附评论分享包，在新工作区验证历史、原版标注、场景和评论。test 检查 A 版交互和异常恢复。case-test 运行 1HHO 三条归档示例，包含缺失映射、序列对照、表格证据和场景重开。iframe-test 以独立来源验证编辑、回执、撤权、迟到事件与只读权限。第一方组件为 UNLICENSED，第三方声明见 THIRD_PARTY_NOTICES.txt，归档资料来源见 fixtures/manifest.json。
