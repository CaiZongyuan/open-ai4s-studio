# Open AI4S TypeScript SDK · M1

宿主把 Core Service 连接传给 connect。需要按工作区启动或发现服务时，将 #19 的 discoverService 和 startService 作为第二个参数注入 connectWorkspace。客户端关闭时中止请求并关闭自身启动的服务，已存在的独立服务和挂载接口继续由原宿主管理。

~~~ts
import { connect } from '@open-ai4s/sdk';

const client = await connect(connection);
try {
  const { operations } = await client.operations.list({ projectId });
  const doc = await client.artifacts.get({ projectId, ref });
  const { output, receipt } = await client.operations.invoke('artifact.get', { projectId, ref });
} finally {
  await client.close();
}
~~~

资源入口与 operations.call 返回操作输出，operations.invoke 另附回执。动态操作名使用 invokeDynamic，结果类型为 unknown。写入传入 idempotencyKey。uploads.stage 暂存字节，structures.import 或通用入口显式提交。assets.read 使用二进制接口。events.subscribe({ projectId, after }) 返回异步迭代器，消费成功后保存 sequence，断线时将该值传给 after。服务拒绝保留 code、missing、status 和适用的 conflict。connect 先核对健康信息和协议，实际调用由服务按当前身份校验。

仓库根执行 pnpm --filter @open-ai4s/sdk test。脚本在仓库外安装本地 SDK 与 contracts 包，禁用提升并严格编译 [第三方入口](test/consumer.mts)。2026-12-16 Windows x64、Node 24.18.0、TypeScript 6.0.3 通过真实服务的 1HHO 上传、固定引用三路对照、重复导入回执、二进制回读、SSE 游标 1 到 2、关闭、四种工作区状态、撤权和缺失目标检查。无交集使用协议 2 的独立 HTTP 夹具，写入数为零。
