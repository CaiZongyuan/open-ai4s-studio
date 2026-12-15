# Molecular Viewer 1.0.0-rc.1

在目录中运行 node verify.mjs 核对所有交付文件摘要、组件关系和运行收据。在 example 目录执行 pnpm install --offline --frozen-lockfile --ignore-scripts 即可从本地归档安装唯一依赖。预构建 host.html 可直接从磁盘打开。按“恢复固定场景”查看 1HHO 归档装配 1、操作符 2 的链 B 和 1123 个固定位置。文件地址后加 ?edit，宿主提供本地导出按钮，将当前选区和视角导出到 JSON。此动作只保存宿主文件，项目修订由授权宿主向 Core 提交。

发行物为自包含浏览器 ESM，使用 WebGL2、Web Crypto、Mol* 5.14.0、archive-v1 和 MVS 1 子集。浏览器只读模式和本地文件导出均独立运行。样例资源来自 CC0 归档，见 samples.json。第一方候选为 UNLICENSED，分发许可待所有者确定。第三方许可和版权原文在 THIRD_PARTY_NOTICES.txt，实际构建贡献与内嵌关系在 sbom.json。

完整复验在仓库根执行 pnpm install --frozen-lockfile、pnpm --filter @open-ai4s/molecular-viewer exec playwright install chromium --only-shell，然后 pnpm --filter @open-ai4s/molecular-viewer release:candidate 新目录绝对路径。浏览器在断网的新上下文运行，主机脚本只从打包的 Viewer 导入。测试目录附三个 WebM、状态截图、外部 TypeScript 入口和两种模式的读回。冷恢复毫秒数是本机一次从按键到恢复选区的耗时，环境与常规性能测量独立。
