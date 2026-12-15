# M4 · 已有结果与固定来源

在仓库根运行 `pnpm test:packages` 和 `node --test packages/core/test/results.mjs`。#54 可录制[双入口样例](../../packages/core/test/results.mjs)中的原始字段、未知字符串、回执警告和未关联行。

## 数据格式

文件支持 UTF-8 JSON 数组（application/json）与逐行 JSON（application/x-ndjson）。行使用全表唯一的 rowId、可选 targetRowId 和 values 对象。values 保存原始字符串、有限数值、布尔或 null。精确格式应保留为字符串。每个文件先经 uploads.stage 或 POST /v1/uploads 暂存，上传顺序与清单中的 files 相同。HTTP 单文件默认上限 8 MiB。

~~~json
[{"rowId":"entry","values":{"resolution":2.1,"tokens":"002.10"}}]
~~~

ResultManifest 按[契约定义](../../packages/contracts/src/schemas.ts)提供 schemaVersion 1、title、sourceKind、producer、固定 inputs、files 和 metrics。每个文件的 assetId 与 sha256 均为原始字节的小写 SHA-256，另给出 byteLength 和 mediaType。来源类别支持 experimental、computational、database、literature、human-annotation 和 unknown。清单可带 sourceUri、methodReference、limitations 和固定 mapping。Core 在导入时单独记录当前身份、时间、操作版本、输入修订和请求摘要。

~~~ts
const { output, receipt } = core.operations.invoke('result.import',
  { projectId, manifest, uploadIds }, { idempotencyKey: 'existing-1' });
const table = core.results.inspect({ projectId, ref: output.ref });
const original = core.assets.read({ projectId, assetId: table.manifest.files[0].assetId });
~~~

result.inspect 返回 manifest、fields 和 rows。字段按已声明的指标键标为 declared 或 unknown，各结果分别保留定义、单位、方向和不确定性。targetRowId 对应 #45 的原始显示行，mapping 的 to 必须属于清单固定输入。仅唯一项附带 objectId。未提供映射、目标不存在或存在歧义时保留原值，并附 link.reason 与 UNLINKED_ROWS 警告。未知字段另有 UNKNOWN_FIELDS 警告。

## 实测范围

#2 的 1HHO 归档提供已有的两个结构级字段。另用独立的人工显示行演练明确、缺失和歧义三种状态。两种格式从另一入口逐字节读回，重试使用原回执。其他来源类别通过带测试标记的清单核对字段保留。来源 URI 仅作记录，外部生产者和声明内容由数据提供者负责。
