# Open AI4S Python SDK

Python 3.11 起可用。同步客户端通过本机 HTTP 连接已启动的 Core Service。运行时仅需 Python 标准库。使用 uv build --wheel python/sdk 构建，随后用 uv pip install 安装生成的 wheel。

~~~python
from open_ai4s import Client, ServiceError

with Client.discover(workspace, discovery_dir) as client:
    print(client.health, client.operations(project_id))
    upload_id = client.upload(project_id, table_bytes)
    response = client.invoke("result.import", {
        "projectId": project_id, "manifest": manifest, "uploadIds": [upload_id]
    }, idempotency_key="example-1")
    ref = response["output"]["ref"]
    print(client.artifact(project_id, ref), response["receipt"]["warnings"])
~~~

使用宿主提供的连接描述时可直接调用 Client(connection)。客户端先核对协议 1。invoke 返回原始 output 和 receipt，call 只返回 output。字段名称和版本沿用 Core 公开目录。固定引用包含 id 与 revision。服务错误可从 ServiceError.status、code、missing、conflict 和 detail 读取。网络中断时，请在原身份和项目下复用首次请求和幂等键。

事件入口 client.events(project_id, after=cursor) 返回同步迭代器，处理每条事件后再保存 sequence。重连传入原项目上次处理完成的序号。空闲连接默认超时 15 秒，可用 timeout 调整。关闭客户端会释放自己的 HTTP 连接，服务生命周期由宿主管理。

## 从干净环境复验

在仓库根运行以下命令。最后一行可追加新的绝对目录，保留 wheel、SHA-256、原始结果文件及脱敏回读记录供 #54 录制。

~~~sh
pnpm install --frozen-lockfile
pnpm --filter @open-ai4s/cli... build
node python/sdk/test/installed.mjs
~~~

[独立 Python 样例](test/consumer.py)与 [Node 宿主](test/installed.mjs)在临时工作区复用 #50 的公开归档结果。另用仅声明协议 2 的本机夹具检查拒绝路径。
