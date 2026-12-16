# Open AI4S 客户端 1.0.0-rc.1

本地验收包面向已安装的 Core 1.0.0-rc.1 与协议 1。TypeScript SDK 和 CLI 使用 Node ^24.18.0、pnpm 11.22。Python 包版本为 1.0.0rc1，声明 Python ≥3.11，独立验收使用 uv 和 CPython 3.13。第一方软件标为 UNLICENSED，公开分发许可待所有者确定。

## 安装和复验

先核对交付的 manifest.json 摘要，再在候选目录运行 pnpm run replay。脚本在临时目录分别安装三个客户端和一个匹配服务，输出每项成功或失败的结果和实测引用。首次安装 Node 依赖需要可用的 npm 源或本地缓存。Python 只安装本地 wheel。核对每项操作的输入、输出、版本、权限与错误可查看 catalog.json。构建阶段的严格 TypeScript 编译结果见 report.txt。

- TypeScript 使用 sdk.tgz，编译示例见 client.mts。连接信息由服务宿主提供。operations.invoke 同时返回结果与回执，artifacts.get 需要固定修订。
- CLI 使用 cli.tgz。安装后执行 sci-artifact operation list --workspace PATH --json 查看目录。将固定引用和项目 ID 放入 input.json，执行 sci-artifact operation call result.inspect --input input.json --workspace PATH --json。失败结果写入标准错误，退出码非零。
- Python 使用 uv venv 和 uv pip install open_ai4s-1.0.0rc1-py3-none-any.whl。示例 client.py 使用 Client.discover 连接原工作区。处理事件后保存项目内序号，重连时使用 after。

在新的 Node 工程使用本地 SDK 或 CLI 时，将本目录的 tgz 放在工程上一级。参照 replay.mjs 的 install，在 package.json 的 dependencies 中声明所需顶层包，例如 @open-ai4s/sdk 取 file:../sdk.tgz。在 pnpm-workspace.yaml 的 overrides 下将未公开发布的同版本依赖分别指定为本地归档。使用 CLI 时需要同版本的 sdk、server、core 与 contracts。SDK 需要同版本 contracts。完整依赖关系、许可和第三方声明见 sbom.json 与 THIRD_PARTY_NOTICES.txt。

## 验收边界

将所有归档放在工程的上一级。以 CLI 为例，以下文件保存为 pnpm-workspace.yaml 后，在空工程执行 pnpm add ../cli.tgz，使用 pnpm exec sci-artifact --help 核对入口。仅安装 TS SDK 时，使用 pnpm add ../sdk.tgz。

~~~yaml
hoist: false
autoInstallPeers: false
overrides:
  "@open-ai4s/contracts@1.0.0-rc.1": file:../contracts.tgz
  "@open-ai4s/core@1.0.0-rc.1": file:../core.tgz
  "@open-ai4s/server@1.0.0-rc.1": file:../server.tgz
  "@open-ai4s/sdk@1.0.0-rc.1": file:../sdk.tgz
~~~

复验以随附的 1HHO.cif 和 table.json 初始化一份固定结果，逐一检查发现、相同授权下的固定对象、结果元数据、原始字段、重试回执和事件页。服务未连接 Viewer，截图应返回 VIEWER_UNAVAILABLE。请求缺失修订应返回 NOT_FOUND。独立协议 2 夹具检查写入前拒绝。每次重放的引用和回执由实际服务生成。命令支持范围见各包说明。

仓库根组装命令为 pnpm --filter @open-ai4s/sdk release:candidate CORE_DIR NEW_DIR。两个目录参数均使用绝对路径。
