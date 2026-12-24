# Open AI4S Python SDK

Python 3.11+ 可用。同步客户端通过本机 HTTP（协议 1）连接已启动的 Core Service，运行时仅依赖 Python 标准库（零第三方运行依赖）。使用 `uv build --wheel python/sdk` 构建 wheel，随后用 `uv pip install` 安装。

## 公开接口

- `Client(connection, *, timeout=15)` / `Client.discover(workspace, discovery_dir=None, *, timeout=15)`：连接本地 Core Service 并自动校验 `protocol` 包含版本 1。
- `client.health` / `client.workspace_id`：服务端健康信息与工作区 ID。
- **精简操作发现（Stage 2 M6）**：
  - `client.workspace(project_id=None, *, include_operations=False)`：调用 `workspace.inspect`，开启 `include_operations=True` 时一并返回授权精简操作摘要。
  - `client.operations(project_id=None, *, detail=None)`：传入 `detail="summary"` 仅返回精简操作摘要（相对全量减少约 **97.2%** 载荷）；省略或 `"full"` 返回完整 JSON Schema 列表。
  - `client.describe(project_id, operation_id, version=None)`：按操作 ID 与可选显式版本号按需拉取单条完整 Schema。
- **结构、产物与事件读写**：
  - `client.upload(project_id, data: bytes) -> str`：二进制暂存原始文件字节，返回 `uploadId`。
  - `client.invoke(operation_id, data, *, version=None, idempotency_key=None, background=False)`：返回完整 `{ "output": ..., "receipt": ... }`。
  - `client.call(operation_id, data, **options)`：仅返回 `output`。
  - `client.artifact(project_id, ref)` / `client.asset(project_id, asset_id) -> bytes` / `client.job(project_id, job_id)`。
  - `client.events(project_id, *, after: int)`：同步 SSE 事件迭代器；每条事件处理完成后保存 `sequence`，重连时传入原项目上次完成的序号。
- `ServiceError`：显式暴露 `status`、`code`、`missing`、`conflict` 与 `detail`。

## Stage 2 `structure-v2` 与精简发现示例

以下示例演示精简按需发现、导入真实 AlphaFold DB v6 预测结构（自动识别 `CC-BY-4.0`）、保存固定残基选区，以及显式捕获非法结构与未声明版本的 `ServiceError`：

```python
import json
from pathlib import Path
from open_ai4s import Client, ServiceError

with Client.discover(workspace, discovery_dir) as client:
    project_id = client.call("project.create", {"name": "KRAS Study"}, idempotency_key="proj-1")["projectId"]

    # 1. 精简操作发现 + 按需拉取单条 Schema
    ws = client.workspace(project_id, include_operations=True)
    summary_ops = client.operations(project_id, detail="summary")
    assert ws["availableOperations"] == summary_ops
    import_schema = client.describe(project_id, "structure.import", version="1.0.0")
    print("Operations:", len(summary_ops), "describe:", import_schema["id"])

    # 2. 导入 Stage 2 structure-v2 结构（AlphaFold DB v6 KRAS，自动识别 CC-BY-4.0）
    raw = Path("examples/fixtures/stage2/data/AF-P01116-F1-model_v6.cif").read_bytes()
    upload_id = client.upload(project_id, raw)
    imported = client.invoke(
        "structure.import",
        {
            "projectId": project_id,
            "uploadId": upload_id,
            "name": "AF-P01116-F1-model_v6.cif",
            "format": "mmCIF",
            "source": "AlphaFold DB v6",
            "attribution": "EMBL-EBI / Google DeepMind, CC-BY-4.0",
        },
        idempotency_key="import-af-kras",
    )
    struct_ref = imported["receipt"]["resultRefs"][0]
    doc = client.artifact(project_id, struct_ref)
    assert doc["payload"]["parserVersion"] == "structure-v2"
    assert doc["payload"]["license"] == "CC-BY-4.0"

    # 3. 从已核验索引构建固定锚点并保存残基 G12 选区
    index = json.loads(client.asset(project_id, doc["assets"][1]["assetId"]))
    g12_ids = sorted(atom["objectId"] for atom in index["atoms"] if atom["authSeqId"] == "12")
    anchor = {
        "kind": "molecular-object",
        "parserVersion": doc["payload"]["parserVersion"],
        "instance": doc["payload"]["instance"],
        "granularity": "residue",
        "objectIds": g12_ids,
    }
    saved = client.call(
        "selection.save",
        {"projectId": project_id, "name": "KRAS G12", "anchor": anchor},
        idempotency_key="save-kras-g12",
    )
    print("Saved selection:", saved["ref"], "atoms:", len(g12_ids))

    # 4. 负例显式拒绝（无静默回退）
    try:
        client.invoke("structure.inspect", {"projectId": project_id, "ref": struct_ref}, version="9.9.9")
    except ServiceError as err:
        assert (err.status, err.code) == (404, "NOT_FOUND")
```

导入带多操作生物装配或多模型的结构时，可在 `structure.import` 输入中直接指定 `"assemblyId": "1", "operatorId": "2"`（如 `7VH8.cif`）或 `"modelId": "2"`（如 `1E0L.cif` / `1E0L.pdb`）。外部结果表导入（`result.import`）与事件流续读示例见 [test/consumer.py](test/consumer.py)。完整支持矩阵与错误码见 [packages/identity/README.md](../../packages/identity/README.md) 与 [packages/contracts/README.md](../../packages/contracts/README.md)。

网络中断时，请在原身份和项目下复用首次请求与相同 `idempotency_key`。关闭客户端会释放自己的 HTTP 连接，服务生命周期由宿主管理。

## 从干净环境复验

在仓库根目录执行：

```sh
pnpm install --frozen-lockfile
pnpm --filter @open-ai4s/cli... build
node python/sdk/test/installed.mjs
node --test packages/core/test/stage2-ingest.mjs packages/core/test/versioning.mjs
```

`python/sdk/test/installed.mjs` 构建独立 wheel 并在隔离 `uv` 环境中运行 [test/consumer.py](test/consumer.py)，同时用仅声明协议 2 的本机夹具检查拒绝路径；`stage2-ingest.mjs` 与 `versioning.mjs` 复验 Python SDK 的 `structure-v2` 导入、多版本路由、精简操作发现与负例拒绝。
