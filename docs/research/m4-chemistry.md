# M4 · 只读二维成分

在仓库根运行以下命令。最后一行可追加绝对输出目录，保留 WebM、分状态截图、原始记录摘要、显式映射和实际解析的对象 ID。浏览器使用本机 Chrome。

~~~sh
pnpm install --frozen-lockfile
pnpm --filter @open-ai4s/studio... build
pnpm --filter @open-ai4s/studio test:chemistry
~~~

检查器仅在项目含 chemical 修订时提供“二维成分”。展开时读取对应原始文件并核对 SHA-256。图中只绘制已有位置、标签和连接，统一按可用面积缩放。显示编号、名称和行次序不参与映射。两端引用和修订必须一致，只有 #45 返回的 unique 行才能触发联动。资源切换和收起时卸载图层并忽略旧的异步结果。绘制使用原生页面元素，WASM、Worker 和临时对象 URL 分配数均为零。

## #54 复验范围

[测试入口](../../apps/studio/chemistry-test.mjs) 使用 [1HHO.cif](../../examples/fixtures/manifest.json) 的 2236 至 2240 号记录和原始档案中明确列出的四条连接。五行界面夹具自带二维显示坐标、行 ID 和映射，仅覆盖 HEM 143 的局部记录，坐标用于显示。重排版本反转输入行，保留原映射。未对应和歧义版本分别提供空映射和重复声明。

2026-12-16 在 Windows x64、Chrome、1440×900 下验证鼠标点选、键盘 Enter、原始记录重排、反向实际画布点击和整个 HEM 143 的反选。缺失或歧义时保留图层并显示原因。阻断单项资产读取后仍可切换到链 A，恢复后重新挂载，单次选择仅产生一次新的解析。断网新上下文通过 display.html、display.js、display.css 直接打开本地只读记录。完整三维联动通过本机服务和 Core 执行。
