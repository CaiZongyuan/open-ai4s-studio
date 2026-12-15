# Open AI4S Studio · M0 实录

[成片](M0.mp4) · [逐句字幕](zh.srt) · [中文旁白](zh.wav) · [集成版本](https://github.com/CaiZongyuan/open-ai4s-studio/commit/faa523062a88c3b5070171941fabe014766fb180)

全片 4 分 29.6 秒。Windows x64，Node 24.18.0，Mol* 5.14.0，Chrome 159，1920 × 1080。原始操作以实际速度录制，旁白期间延长结果画面的停留时间。安装验证约 43 秒，中间等待已剪辑。旁白使用 Sambert 知厨，16 kHz。

## 章节

- 00:00.0　公开档案与独立安装
- 01:13.6　交接基线与缺测
- 01:44.2　实例身份与网页回显
- 02:49.0　缺件拒绝与离线恢复
- 03:30.6　渲染负载与测量结果

## 证据与讲稿

研究观察缺测，四次计数均为演练。三档各 20 次冷启动和 20 次热启动，点击各 3 次。基础档和人工压力档点击 p95 分别为 270.1 和 56.9 毫秒，超过 50 毫秒目标。性能页的单次演示与正式分布分别记录。[120 轮原始数据](https://github.com/CaiZongyuan/open-ai4s-studio/blob/faa523062a88c3b5070171941fabe014766fb180/apps/mol-spike/benchmark/baseline.jsonl)

### 00:00,000 – 00:16,800　1HHO 修订与许可

[#2](https://github.com/CaiZongyuan/open-ai4s-studio/issues/2) · [复验入口](https://github.com/CaiZongyuan/open-ai4s-studio/blob/faa523062a88c3b5070171941fabe014766fb180/fixtures/README.md) · 原片 inputs/page@e3102e0882ce37a6a3afdfd522fce2c8.webm 从 0 秒起

同一个对象交给另一个工具，怎样确认它还在原来的位置？我们先从这份血红蛋白档案开始。右上角是本次集成提交。终端里可以查到作者、版本和公开许可。

### 00:16,800 – 00:29,800　原始文件摘要

[#2](https://github.com/CaiZongyuan/open-ai4s-studio/issues/2) · [复验入口](https://github.com/CaiZongyuan/open-ai4s-studio/blob/faa523062a88c3b5070171941fabe014766fb180/fixtures/README.md) · 原片 inputs/page@e3102e0882ce37a6a3afdfd522fce2c8.webm 从 5.45 秒起

这里有三个文件，其中两个记录了同一结构。每行都给出文件大小和完整摘要。即使文件名相同，换过内容也会被发现。

### 00:29,800 – 00:45,800　Gemmi 交叉核对

[#2](https://github.com/CaiZongyuan/open-ai4s-studio/issues/2) · [复验入口](https://github.com/CaiZongyuan/open-ai4s-studio/blob/faa523062a88c3b5070171941fabe014766fb180/fixtures/README.md) · 原片 gemmi/page@046d69da4c5f0717c4e0dbd54089d1c6.webm 从 0 秒起

我们用独立解析器核对这两种格式。两千三百九十六个位置的对象标识和坐标逐项一致。第三份文件含有二十四条替代构象记录，用来检查有歧义的选择。

### 00:45,800 – 00:56,600　打包与隔离安装，耗时 43 秒

[#3](https://github.com/CaiZongyuan/open-ai4s-studio/issues/3) · [复验入口](https://github.com/CaiZongyuan/open-ai4s-studio/blob/faa523062a88c3b5070171941fabe014766fb180/docs/research/m0-packages.md) · 原片 core/page@c1ef43b75b1e75b362815711035782c9.webm 从 0 秒起

接下来，把库和服务分别装进两个空目录。完整命令用了约四十三秒，画面略去中间的安装等待。

### 00:56,600 – 01:13,600　健康检查与写入权交还

[#3](https://github.com/CaiZongyuan/open-ai4s-studio/issues/3) · [复验入口](https://github.com/CaiZongyuan/open-ai4s-studio/blob/faa523062a88c3b5070171941fabe014766fb180/docs/research/m0-packages.md) · 原片 core/page@c1ef43b75b1e75b362815711035782c9.webm 从 28.8 秒起

库打开工作区，关闭时没有监听端口。独立服务接手后，外部请求返回两百。这时再开一个写入者，会收到工作区忙的提示。等服务退出，库就能重新接管。

### 01:13,600 – 01:44,200　四轮虚构计数演练，实际观察零次

[#1](https://github.com/CaiZongyuan/open-ai4s-studio/issues/1) · [复验入口](https://github.com/CaiZongyuan/open-ai4s-studio/blob/faa523062a88c3b5070171941fabe014766fb180/docs/research/README.md) · 原片 research/page@dac59478e14047bfac6130dabef186de.webm 从 0 秒起

现在看交接计时。这四轮都是脚本演练。计时从完成选择开始，到接收方返回可核对的对象结束。第二轮选错了实例，第三轮连接中断。两轮都保留耗时，也都计入分母。第四轮补录后才成功，其中重选花了十二秒。四轮里只有一次直接找对。真实参与者目前为零，效率变化还要补测。

### 01:44,200 – 02:00,800　同名对象与固定引用

[#4](https://github.com/CaiZongyuan/open-ai4s-studio/issues/4) · [复验入口](https://github.com/CaiZongyuan/open-ai4s-studio/blob/faa523062a88c3b5070171941fabe014766fb180/packages/identity/README.md) · 原片 identity/page@3c2be7a611220e632104fb3fe258dcc3.webm 从 0 秒起

看这两行，显示名称和记录号相同，但前面的标识不同。这里保留了原始文件、结构修订和装配操作的信息。引用指向另一份复制体时，系统会拒绝回显。

### 02:00,800 – 02:13,600　原子与装配实例

[#5](https://github.com/CaiZongyuan/open-ai4s-studio/issues/5) · [复验入口](https://github.com/CaiZongyuan/open-ai4s-studio/blob/faa523062a88c3b5070171941fabe014766fb180/apps/mol-spike/README.md) · 原片 web/pick.webm 从 0 秒起

打开网页，两个实例一共显示四千七百九十二个位置。先点一个原子。右侧显示它所属的实例，还有选中和回显的数量。

### 02:13,600 – 02:23,800　残基和链

[#5](https://github.com/CaiZongyuan/open-ai4s-studio/issues/5) · [复验入口](https://github.com/CaiZongyuan/open-ai4s-studio/blob/faa523062a88c3b5070171941fabe014766fb180/apps/mol-spike/README.md) · 原片 web/pick.webm 从 11.7 秒起

切换到残基，这个位置对应九个原子。再切到整条链，右侧的两个数字都是一千一百二十三。

### 02:23,800 – 02:37,400　第二个实例与投影切换

[#5](https://github.com/CaiZongyuan/open-ai4s-studio/issues/5) · [复验入口](https://github.com/CaiZongyuan/open-ai4s-studio/blob/faa523062a88c3b5070171941fabe014766fb180/apps/mol-spike/README.md) · 原片 web/pick.webm 从 24.4 秒起

现在点击另一个实例的同名链。数量一样，但操作符变成了二，首个对象的标识也变了。独立测试比较了两个完整集合，交集为空。

### 02:37,400 – 02:49,000　重载与卸载再挂载

[#5](https://github.com/CaiZongyuan/open-ai4s-studio/issues/5) · [复验入口](https://github.com/CaiZongyuan/open-ai4s-studio/blob/faa523062a88c3b5070171941fabe014766fb180/apps/mol-spike/README.md) · 原片 web/pick.webm 从 36 秒起

刷新页面，再卸载并重新加载视图。仍然选中第二个实例。旧视图迟到的点击也不能覆盖当前选区。

### 02:49,000 – 03:00,600　缺少结构文件

[#6](https://github.com/CaiZongyuan/open-ai4s-studio/issues/6) · [复验入口](https://github.com/CaiZongyuan/open-ai4s-studio/blob/faa523062a88c3b5070171941fabe014766fb180/apps/mol-spike/verify-scene.mjs) · 原片 web/scene.webm 从 0 秒起

现在断开网络，只打开场景描述。右侧提示缺少结构。颜色和标签能读出来，但无法还原三维选区。

### 03:00,600 – 03:15,400　补齐原件，旋转并导出

[#6](https://github.com/CaiZongyuan/open-ai4s-studio/issues/6) · [复验入口](https://github.com/CaiZongyuan/open-ai4s-studio/blob/faa523062a88c3b5070171941fabe014766fb180/apps/mol-spike/verify-scene.mjs) · 原片 web/scene.webm 从 6.1 秒起

补上原始文件，摘要通过后就能看到结构。拖动改变视角，然后保存场景。把导出的描述和原始结构放在一起，下一次就能重新打开。

### 03:15,400 – 03:30,600　干净浏览器断网重开

[#6](https://github.com/CaiZongyuan/open-ai4s-studio/issues/6) · [复验入口](https://github.com/CaiZongyuan/open-ai4s-studio/blob/faa523062a88c3b5070171941fabe014766fb180/apps/mol-spike/verify-scene.mjs) · 原片 web/cold.webm 从 0 秒起

这是一个全新的离线浏览器环境。重新加载后，视角、颜色、标签和全部选区标识都通过了对照。悬停和撤销历史只在当前页面保留。

### 03:30,600 – 03:39,000　单次示范与交互

[#7](https://github.com/CaiZongyuan/open-ai4s-studio/issues/7) · [复验入口](https://github.com/CaiZongyuan/open-ai4s-studio/blob/faa523062a88c3b5070171941fabe014766fb180/apps/mol-spike/benchmark/README.md) · 原片 bench/perf.webm 从 0 秒起

最后看三档负载。左上角是这次演示的读数。基础档加载两万多个位置。

### 03:39,000 – 03:49,600　双结构常规负载

[#7](https://github.com/CaiZongyuan/open-ai4s-studio/issues/7) · [复验入口](https://github.com/CaiZongyuan/open-ai4s-studio/blob/faa523062a88c3b5070171941fabe014766fb180/apps/mol-spike/benchmark/README.md) · 原片 bench/perf.webm 从 8.6 秒起

常规档同时载入两份真实档案，共八万多个位置。计时分别记录解析、首帧和能够拾取的时刻。

### 03:49,600 – 04:01,400　人工压力负载

[#7](https://github.com/CaiZongyuan/open-ai4s-studio/issues/7) · [复验入口](https://github.com/CaiZongyuan/open-ai4s-studio/blob/faa523062a88c3b5070171941fabe014766fb180/apps/mol-spike/benchmark/README.md) · 原片 bench/perf.webm 从 16.9 秒起

压力档把同一份档案摆放四次，构成超过二十三万个位置的人工负载。我们对照了每次加载的数量和实际点击的记录。

### 04:01,400 – 04:29,600　120 次加载与九轮交互

[#7](https://github.com/CaiZongyuan/open-ai4s-studio/issues/7) · [复验入口](https://github.com/CaiZongyuan/open-ai4s-studio/blob/faa523062a88c3b5070171941fabe014766fb180/apps/mol-spike/benchmark/README.md) · 原片 perf/page@7a6c753f6a1a30139a13e0bbee7a26c2.webm 从 0 秒起

回到正式采样。三个档位分别做了二十次冷启动和二十次热启动。一百二十次加载都通过了检查。每档只测了三次点击，所以第九十五百分位就是最慢的一次。基础档约二百七十毫秒，压力档约五十七毫秒，都超过五十毫秒的目标。完整轮次和重放命令已经附在交付记录里。


