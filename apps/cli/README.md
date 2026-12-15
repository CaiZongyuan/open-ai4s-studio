# sci-artifact · M1

使用 Node 24.18 和 pnpm 11.22。安装 CLI 后，使用 `--workspace` 指定本地工作区，默认采用当前目录。自定义服务发现目录时，每次调用都传入相同的 `--discovery-dir`。

~~~sh
sci-artifact --help
sci-artifact workspace inspect --workspace ./research --json
sci-artifact project create --name Demo --workspace ./research --json
sci-artifact project list --workspace ./research --json
~~~

将以下命令的 PROJECT_ID 换成创建结果中的 output.projectId。结构文件采用已验证的原始档案。选区引用使用 selection.save 返回的 output.ref。

~~~sh
sci-artifact structure import ./1HHO.cif --workspace ./research --project PROJECT_ID --json
sci-artifact operation list --workspace ./research --project PROJECT_ID --json
sci-artifact operation describe selection.get --workspace ./research --project PROJECT_ID --json
sci-artifact selection get --workspace ./research --project PROJECT_ID --id SELECTION_ID --revision 1 --json
sci-artifact operation call selection.get --workspace ./research --input fixed.json --json
~~~

fixed.json 格式如下。使用 `--input -` 从标准输入读取相同 JSON。通用调用可用 `--version` 指定操作版本，默认为 1.0.0。

~~~json
{"projectId":"PROJECT_ID","ref":{"id":"SELECTION_ID","revision":1}}
~~~

成功时标准输出包含 output 与 receipt。默认幂等键由操作 ID、版本和输入的 JSON 序列计算。重复提交同一命令返回原回执。需要创建独立副本或者跨工具重试时，使用 `--idempotency-key` 显式指定键。

CLI 通过 TS SDK 发现并复用独立服务或宿主挂载的 HTTP 接口。工作区空闲时临时启动服务，命令完成后关闭。使用 `sci-artifact serve --workspace ./research` 让新服务持续运行，按 Ctrl+C 退出。已有服务时返回其地址和工作区 ID。纯 Library 持锁时，请在原宿主挂载服务或关闭实例后重试。

失败时标准错误输出包含错误信息，启用 `--json` 后格式为 error 对象。退出码 0 表示成功，2 表示输入或协议不兼容，3 表示工作区占用，4 表示访问被拒，1 表示其他失败。

## #24 复验

在仓库根运行 `pnpm --filter @open-ai4s/cli test`。脚本将五个本地打包物安装到仓库外的两个空目录。终端环境只声明 CLI，测试宿主声明 Core 和 Server。比较同一固定选区在命令行、服务与持锁宿主中的结果，并核对四种工作区状态、无效授权、协议不兼容、服务失联和原持有者释放后的恢复。
