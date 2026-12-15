# M2 · 双宿主复验

在仓库根运行以下命令。最后一条可追加新的绝对证据目录，保留两段 1440×900 WebM、三个安装锁清单、页面截图与 checks.json。

~~~sh
pnpm install --frozen-lockfile
pnpm --filter @open-ai4s/embed-example exec playwright install chromium --only-shell
pnpm --filter @open-ai4s/embed-example test
~~~

install.mjs 将六个本地发行物打包，在仓库外创建三个隔离项目。普通 DOM 宿主只安装 Viewer，通过宿主提供的读取接口定位 1HHO。React 宿主安装 Viewer、SDK 和 React，组件卸载时释放 Viewer 和 SDK。第三个工程运行 Service、CLI 和 Node SDK。禁用提升、自动安装同伴依赖及安装脚本。Playwright 提供两页静态 HTML、脚本和宿主授权接口。React 页通过浏览器 SDK 对实际回环服务发出请求。

2026-12-16 Windows x64 实测，两页同时挂载同一项目，点击 HEM 143 核对 43 个位置。React 键盘保存标注，按回执里的固定引用从 CLI 和 SDK 读回完全相同的产物，服务事件含同一回执 ID。撤销写权限后保留草稿，原历史可读，恢复授权后重试成功。DOM 切换到另一项目后再释放旧的选区回读，检查器及列表保持新项目内容。分别卸载两页并检查画布回收。

此案例复用 #27 的先选中、输入、确认后回读、失败保留草稿交互。宿主实现独立消费页，正式工作台布局由 #30 交付。
