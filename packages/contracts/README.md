# M1–M2 操作契约

从安装包读取预览协议 1.0.0 的 24 项 M1 定义和 M2 场景导出操作 scene.exportMVS。JSON 目录包含逐项输入样例、JSON Schema、引用和五种 M1 产物。其余类型按计划分期注册。迁移策略 preserve-v1 保留首版结构和原解析器标识。新增破坏性变化须并存新版本并回读冻结样例。

~~~ts
import { getOperation, type OperationInput } from '@open-ai4s/contracts';
import catalog from '@open-ai4s/contracts/catalog.json' with { type: 'json' };

const input: OperationInput<'artifact.get'> = { projectId: 'demo', ref: { id: 'archive', revision: 1 } };
getOperation('artifact.get', '1.0.0').input.parse(input);
console.log(catalog.operations.length);
~~~

目录描述预览能力。Core 在发现和执行时核对授权、资源归属与引用语义。请求上下文负责身份和幂等键，响应上下文负责回执。示例 ID 仅用于验证契约形状。唯一运行依赖 Zod 4.6.7（MIT，解包约 6.15 MB）生成类型、运行校验和 JSON Schema，迁移工具时逐项对照目录及成功与拒绝样例。

在仓库根执行 pnpm --filter @open-ai4s/contracts test。脚本构建并核对计划 §8.2，拒绝重复类型、重复操作版本和悬空引用，在仓库外安装本地包并比较目录摘要、运行 TypeScript 与旧版选区回读。#24 可录制安装结果、冻结锚点和拒绝记录。
