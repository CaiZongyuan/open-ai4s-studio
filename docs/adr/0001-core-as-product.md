# Core 独立安装、验收与发布

研究人员需要在 Web、脚本和外部 Agent 之间交接同一份科研产物，集成开发者也需要在自己的应用里完成这些操作。Core 独立提供项目、资产、修订、对象定位、领域操作和协作记录，Studio、Viewer、SDK、CLI 与 Agent 集成按公开契约消费这些能力。Core 通过自身验收即可发布，完整编辑器与 iframe 的进度由 Studio 单独承担。

## 取舍

把本地服务、浏览器界面和内置类型装进一个 CLI 可以简化首次安装，Open Artifacts 的 [CLI 打包脚本](https://github.com/openartifactsai/open-artifacts/blob/95e061f7fbdd9870ad3e1fb544f0d26c29e0cc69/scripts/build-npm.mjs#L291-L340) 采用了这种方式。AI4S 优先满足无界面的独立使用，需要为各发布单元维护兼容范围、隔离安装测试与共同的契约样例。

## 验收

在两套空白环境中分别验证 [Core Library 和 Core Service](0003-core-library-and-service.md)。两种入口均需独立完成导入案例、保存选区和标注、重启并按固定引用读回。各客户端用同一案例验证对象与版本，完整产品体验另按 [实施计划](../open-ai4s-studio-plan.md) 验收。

## 首次分发

M1 通过后向集成开发者交付 Core Developer Preview，让他们在 Viewer 和 Studio 完成前就能验证嵌入、调用和重启恢复。预览版随附 TS SDK 与 CLI 供接入验证，Library 和 Service 仍分别接受隔离安装测试。M5 的正式发布另行验证项目迁移、协作历史与兼容性。
