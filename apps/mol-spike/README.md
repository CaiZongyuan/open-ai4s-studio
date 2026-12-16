# M0 · 1HHO 选区往返

在仓库根目录使用 Node 24.18 和 pnpm 11.22 执行以下命令。离线机器需要事先安装 Chromium 和依赖。

~~~sh
pnpm install --frozen-lockfile
pnpm --filter @open-ai4s/mol-spike... build
pnpm --filter @open-ai4s/mol-spike exec playwright install chromium --only-shell
pnpm --filter @open-ai4s/mol-spike test
pnpm --filter @open-ai4s/mol-spike start
~~~

打开终端打印的回环地址，在两个分子实例上分别用原子、残基和链点击。核对右侧的实例、对象数和回显数。切换投影、重载页面、卸载再加载，观察同一引用的恢复。选区由当前标签页的 sessionStorage 暂存。Ctrl+C 关闭服务。

## 实录和对照

给 test 命令追加一个新的绝对目录会保存 1920×1080 WebM 实录、六次点击截图与 checks.json。脚本通过 Mol* 拾取查找两个实例上可见的 B 链聚合物原子，随后用真实鼠标事件点击。独立 Node 进程从仓库原始 1HHO.cif 读取 #4 索引，以记录号定位，按标签链和序列号自行展开预期集合。浏览器走 Mol* 的残基和链展开，按装配、操作符、模型、原子记录号映射，回显后从 Mol* 选择管理器读回整组 ID。对比完整锚点，保留 expected、anchor 和 echo。

2026-12-15 Windows x64，Chromium 160.0.8195.19，WebGL2，允许 SwiftShader，DPR 1。1HHO 装配 1 两份各 2396 个原子位置，全部唯一匹配。操作符 1、2 的 B 链各 1123 个 ID，交集为空。拾取记录 1238、1451 对应的残基分别有 9、6 个位置。Mol* 读出两条聚合物序列长度 141、146。投影切换、重载及重新挂载都保留目标。卸载移除画布并触发 WebGL context lost。向旧点击流重投真实事件，当前选区保持一致。缺少操作符、操作符 3、旧实例调用分别报告 AMBIGUOUS_OPERATOR、UNREPRESENTABLE、VIEWER_DISPOSED。

## 依赖与边界

- Mol* 5.14.0（MIT）采用稳定版 PluginContext，演示仅装载 #4 已验证的 1HHO.cif 装配 1 和空间填充表示。可替换边界为 viewer.ts 的拾取与回显。序列轨道交互待 #47。
- esbuild 0.27.4（MIT）将 TypeScript 检查后的页面构建为约 3.0 MiB 的单个 ESM，依赖平台二进制可选包。pnpm 禁用 esbuild 安装脚本及 Scarf 安装遥测。构建器可以替换，需复测浏览器导入及离线资源。
- 这一页使用原生表单和 Mol* 画布。React 与 React DOM 19.3.1 作为 Mol* 同伴依赖解析。正式 A 版的 React 宿主、组件生成和 Agent Bridge 留待工作台验收。Playwright 1.66.0（Apache-2.0）只用于复验和实录。Core 和 Service 的发布依赖均独立。
- 其他结构、组合操作符、部分装配及性能指标超出本次测量。无法逐一映射的来源直接报错。场景序列化和负载测量分别由 #6、#7 验证。

## #6 · 从磁盘恢复离线场景

按上面的步骤安装依赖、构建并准备 Chromium。在 dist 目录直接打开 scene.html，选择同目录的 1HHO.mvsj 和 1HHO.cif。载入后拖动结构，点击“保存当前视角”。关闭页面，清缓存或使用新浏览器上下文，断网打开同一 HTML，选择下载的 saved.mvsj 和原始 CIF。离线分发需要保留 scene.js。原始文件的分发与作者信息见 [样例清单](../../examples/fixtures/manifest.json)。

| 处理 | 外部文件到页面 | 页面到文件 |
| --- | --- | --- |
| 往返 | MVS 1 单场景，按样例节点顺序。1HHO.cif 使用 #4 的固定摘要和结构修订 1，装配 1，操作符 1 或 2 的 B 链，空间填充、六位十六进制颜色、标签文字、相机位置、目标与上方向 | Mol* MVS 构建器输出相同子集，按视场角归一化当前相机。链选择由带标签的 component 映射，语义对象集合从 #4 重建 |
| 预览 | 右栏展示标签，交互高亮由本地渲染器管理 | 标签排版、悬停、操作历史和元数据说明不保存，导出时间重新生成 |
| 拒绝 | 缺件、摘要不符、任意其他 URL、未支持的表示和选择表达式。页面仅解析文件输入，禁止网络连接 | 拒绝后清除旧画布并关闭保存。结构丢失时保留可解析的标签、相机及颜色信息，补齐原件再恢复选区 |

仓库根执行 pnpm --filter @open-ai4s/mol-spike test:scene，可追加绝对输出目录记录两段 1080p WebM、截图、导出文件和 checks.json。脚本使用两个全新离线 Chromium 上下文，从外部样例开始，实拖旋转并重开下载物。2026-12-15 Windows x64 实测操作符 2 的 1123 个 ID 与独立 Node 索引相符，表示、标签和颜色一致，相机各分量误差小于 1e-5。两次请求列表都只有本地 scene.html 和 scene.js。缺件、截断、外链、cartoon 四项分别返回 ASSET_MISSING、UNSUPPORTED_SOURCE、EXTERNAL_URI_BLOCKED、UNSUPPORTED_MVS。
