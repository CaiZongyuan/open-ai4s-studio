# M2 · 固定场景与 MVSJ

在仓库根运行以下命令。浏览器检查使用本机稳定版 Chrome。最后一行可以追加仓库外的新目录，保留三段 WebM、截图、两版 MVSJ 和包含完整选区的回读 JSON。

~~~sh
pnpm install --frozen-lockfile
pnpm --filter @open-ai4s/core... build
pnpm --filter @open-ai4s/molecular-viewer build
pnpm --filter @open-ai4s/molecular-viewer test:scene
~~~

[独立宿主](../../../packages/molecular-viewer/test/scene.mjs)在本地 Core 导入固定档案并保存 B 链选区。页面用 project 取得宿主提供的项目及固定引用，sceneOperation 调用同一 Core。#30 负责接入完整工作台。#34 可从缺件提示、恢复、键盘旋转、两版保存、冲突和离线冷启动中选取镜头。

- [外部样例](../../mol-spike/1HHO.mvsj)使用 MVS 1，单一相对地址 1HHO.cif，装配 1、指定操作的 B 链标签、单一空间填充或丝带表示、十六进制颜色与相机。标签在画布角落展示。其他 URI、表示或树字段按缺项提示拒绝。页面使用项目内已固定的本地资产。索引和标签映射仅覆盖已核验的样例。
- scene.create 和 scene.save 在既有场景结构中接受可选 mvs。Core 为每一版保留内容寻址的 MVSJ，scene.exportMVS 需要 artifact:read 和 asset:read。历史上只含 display 的 M1 修订可读，导出时报告 UNSUPPORTED_FORMAT。Studio 面板、显隐、渲染器版本与选区引用随场景修订保存。外部文件须随附原始结构。悬停、撤销历史和临时高亮留在当前页面。
- Windows Chrome 实测两版分别重新启动并重新导入，Mol* 5.14.0 回显 1,123 个固定 ID。相机按归一化视场转换，向量各分量绝对容差 1e-5。故障演示包含外部地址、缺资产、不支持的表面表示、加载取消与过期修订。
