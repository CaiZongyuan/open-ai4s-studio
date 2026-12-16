# M2 · 只读分子视图

普通 DOM 宿主为容器指定宽高，提供按固定引用授权的字节读取函数和事件接收函数。示例见 test/host.mjs。Viewer 使用 Mol* 5.14.0 和 archive-v1，在构建时将两个模块打入 ESM。浏览器需支持 WebGL 和 Web Crypto。

~~~js
import { createViewer } from '@open-ai4s/molecular-viewer';

const viewer = createViewer(container, {
  read: (source, signal) => localAssets.read(source, signal),
  emit: event => console.log(event),
});
await viewer.load({ id, revision, sha256, format: 'mmCIF' });
viewer.reset();
viewer.dispose();
~~~

load 默认加载原始模型，可为 1HHO.cif 指定 assemblyId 为 '1'。支持的原始字节与来源见 [样例清单](../../examples/fixtures/manifest.json)。切换、cancel 和 dispose 均中止当前读取。宿主应监听 AbortSignal 停止自身工作。取消返回后旧结果失效。错误通过 error 事件与被拒绝的 Promise 报告。ready 事件包含固定来源、全量位置数、渲染器版本及首个拾取记录号。拖动旋转、右键拖动平移、滚轮缩放。聚焦视图后可用方向键、Shift 加方向键、加减键与 Home。

## 独立安装和 #34 实录

~~~sh
pnpm install --frozen-lockfile
pnpm --filter @open-ai4s/molecular-viewer... build
pnpm --filter @open-ai4s/molecular-viewer exec playwright install chromium --only-shell
pnpm --filter @open-ai4s/molecular-viewer test
~~~

最后一行可追加绝对证据目录。打开输出的 host.html 可离线操作，保留同目录的 host.js。测试还保存 WebM、截图及 events.json。脚本从仓库外新建工程离线安装 tgz，打包宿主示例和三份 CC0 结构，断网运行 Chromium。2026-12-16 Windows x64 实测 1HHO mmCIF 与 PDB 分别 2396 个位置、1AKE 3816 个位置。确认键盘操作改变画布、慢请求被替换、取消与卸载后旧结果失效、禁用 WebGL 明示原因及重试恢复。退出前 5 个上下文均释放，活动 Worker 和临时 URL 各 0。该宿主只展示加载与只读操作，检查器编辑与权限交接由下游验证。
