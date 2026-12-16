# M1 · #19 独立服务与宿主挂载

在仓库根执行 `pnpm install --frozen-lockfile` 和 `pnpm test:packages`。[仓库外客户端](../../tools/tests/packages/service.mjs) 先连接打包的独立服务，再让已安装的 Library 接管同一工作区，显式挂载 HTTP 服务，重放同一批请求。#24 可录下两个 24 项检查结果、写入争用与服务关闭后的重新打开。

~~~js
import { discoverService, mountService, startService } from '@open-ai4s/server';
const service = await startService({ workspace, discoveryDir });
try {
  const connection = await discoverService({ workspace, discoveryDir });
  const headers = {
    authorization: 'Bearer ' + connection.token,
    'x-ai4s-workspace': connection.workspaceId,
    'x-ai4s-protocol': '1',
  };
  const response = await fetch(connection.url + '/v1/operations', { headers });
  console.log((await response.json()).operations.map(op => op.id));
} finally {
  await service.close();
}
~~~

可执行入口为 `ai4s-server <workspace> [discoveryDir]`，标准输出仅含本机 URL。独立实例默认使用拥有工作区权限的 local 身份。Node 宿主可以向 startService 传入 currentIdentity。已持锁时使用 `await mountService({ core, discoveryDir })`，授权跟随原 Core 当前身份，身份变更会中断旧连接的访问。挂载服务关闭后 Library 保持写入权。关闭原 Core 时自动卸载。

默认监听 127.0.0.1 动态端口，可传 port 指定。发现文件默认位于当前用户 .open-ai4s/services，按工作区规范路径隔离。连接包含 url、workspaceId、token 和毫秒时间戳 expiresAt。令牌有效期 15 分钟，过期后由宿主重新挂载或重启。诊断与录屏仅展示地址、HTTP 状态、操作 ID、游标与已核准的业务结果。

| 请求 | 输入与结果 |
| --- | --- |
| GET /v1/health | 公开版本和协议范围 |
| GET /v1/operations | 可选 projectId 查询参数，返回授权目录 |
| POST /v1/operations/:id | JSON 传 input、version、idempotencyKey、background，后面三项按需提供。返回 output 与 receipt |
| GET /v1/artifacts/:id/revisions/:revision | 用 projectId 查询参数读取固定产物 |
| POST /v1/uploads | 用 projectId 暂存二进制请求体，返回 uploadId。正式导入须显式调用 structure.import |
| GET /v1/assets/:assetId | 用 projectId 按引用读取原始二进制 |
| GET /v1/jobs/:jobId | 用 projectId 查询任务状态 |
| GET /v1/events | 用 projectId 与 after 补取 SSE，重连优先使用 Last-Event-ID |

除健康检查外，所有路由需要示例中的三个请求头。协议不兼容返回 426，授权失败返回 403，修订冲突返回 409。错误体为 error 对象，包含 code、message、missing 和适用的 conflict。JSON 上限 1 MiB，默认二进制上传上限 8 MiB，可配置 maxUploadBytes。接收端分块检查长度，当前静态案例会在 Core 处理前拼合为完整字节。

Windows x64 上两种服务入口均执行 24 项操作，SSE 读回的最终游标为 9。无效令牌、错误工作区、无兼容协议、超限上传、跨项目资产读取和过期修订均按预期拒绝。独立服务持锁时竞争启动收到 WORKSPACE_BUSY。宿主卸载 HTTP 后再次竞争仍收到 WORKSPACE_BUSY。
