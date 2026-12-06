# Carry Education Kit 教育工具包

[English](README.md)

这是一个本地优先的课程工具包。你可以用 Markdown、媒体和测验编写课程，并将课程导出为可离线打开的独立 HTML 文件。工具包包含浏览器课程编辑器、验证器和参考阅读器。学习者只需用浏览器打开导出的文件。

**[更新记录](CHANGELOG.zh-CN.md)** · [截图与浏览器检查说明（英文）](docs/portfolio/README.md) · [发布流程（英文）](docs/releasing.md)

[教育规范](spec.zh-CN.md) 定义了可移植的 0.1 和 0.2 课程格式。0.2 新增来源证据和开放式问题自评，已有 0.1 课程包继续受到支持。工具包最初属于 [Carry 学习应用](https://github.com/iandorsey00/carry)，现已在本仓库独立维护。[原始架构评估（英文）](https://github.com/iandorsey00/carry/blob/296d1f4/docs/education-spec-assessment.md)

## 界面截图

**课程编辑器** — 组织课节和卡片，编写题目、设置正确选项并预览课程。

![课程编辑器展示虚构课程大纲及单选题编辑界面](docs/portfolio/screenshots/01-course-builder.png)

**离线阅读器** — 逐张学习卡片，带有可展开参考来源的编号引文。

![独立课程阅读器展示学习目标、正文及已展开的编号参考来源](docs/portfolio/screenshots/03-source-linked-reader.png)

<details>
<summary>更多截图：来源学习、作者审核和课程总结</summary>

**从来源学习** — 根据文字稿和学习目标准备课程。

![使用虚构服务团队文字稿的课程准备界面](docs/portfolio/screenshots/02-learn-from-a-source.png)

**作者审核** — 跳转卡片、查看答案并运行自动检查。

![作者审核预览展示测试控件、检查结果及答案](docs/portfolio/screenshots/04-author-review.png)

**课程总结** — 回顾要点、查看练习结果，并可选择下载可编辑副本。

![课程总结页展示要点、练习结果和可编辑 JSON 下载](docs/portfolio/screenshots/05-course-complete.png)

</details>

所有截图均使用虚构示例资料。

## 英文与简体中文

两个课程编辑界面和独立阅读器均提供**界面语言**选择器（English / 简体中文）。编辑器初次打开时跟随浏览器语言，并在本机记住手动选择。课程语言与界面语言独立设置：制作简体中文课程时请选择 `zh-CN`。中文文字稿准备流程会生成中文初始课程内容和 AI 生成请求，并保留原始来源文字。

离线 HTML 默认使用课程语言显示内置控件。学习者和作者可以随时切换界面语言，课程正文、题目、答案和来源引文不会被自动翻译，当前回答及练习记录也不会丢失。导航、引文、验证消息、练习反馈、引导式竖式加法、课程总结和作者审核均支持简体中文。标准格式字段、路径和技术标识保持不变；浏览器及操作系统文件对话框、底层解析器技术详情采用各自的语言设置。不受支持的语言标签默认使用英文。

体验[虚构的中文图书馆研讨室课程](examples/library-zh-CN/course.json)：

```sh
npm run validate -- examples/library-zh-CN
npm run read -- examples/library-zh-CN library-zh-CN.html
```

![中文课程编辑器，展示虚构图书馆研讨室单选题](docs/portfolio/screenshots/06-chinese-course-builder.png)

![中文独立阅读器，展示学习目标、对照表和来源引文](docs/portfolio/screenshots/07-chinese-course-reader.png)

如需中文命令行消息，请设置环境变量 `CARRY_UI_LANGUAGE=zh-CN`（未设置时使用系统语言）。Schema 和文件名保持可移植格式。[翻译维护说明（英文）](i18n/README.md)。

已有导出的 HTML 可继续独立运行。练习记录与相应导出文件匹配；升级工具包后如需继续使用原有记录，请保留原始 HTML。


## 从已有资料学习

启动编辑器后，选择 **从资料学习 / 打开课程包**，地址为 <http://127.0.0.1:4176/learn>。导入文字稿，描述学习需求，生成可编辑起点和 AI 生成请求。将请求交给获准处理资料的助手，导入其返回的课程包 JSON，审核文件并导出离线 HTML。工具在本机完成准备和验证，作者自行决定是否将下载的请求发送给外部助手。

课程包编辑器可重新打开权威 `course/` 目录，保留外部修改和支持的专用组件。离线阅读器提供编号引文、可折叠参考来源、开放式参考答案和标准、会话复习列表及可移植练习记录。[会议学习流程](docs/meeting-workflow.zh-CN.md) · [架构与教学设计](docs/design.zh-CN.md)

Carry Education Kit 是独立的通用学习工具包。Carry 是另一个数学和物理学习网站，作者和学习者可以独立使用本工具包。

## 启动课程编辑器

安装 Node.js 和 npm。工具包已在 Node.js 24 上测试。在工具包根目录打开终端并运行：

```sh
npm ci
npm run builder
```

命令运行期间，在浏览器中打开[课程编辑器](http://127.0.0.1:4176/)。编辑器只在本机监听。首次安装依赖通常需要访问 npm 软件源，安装后可以离线编写、验证和导出。在终端中按 Ctrl+C 即可停止编辑器。

1. 打开 **课程详情**，填写标题、语言标签和许可证或权利声明。语言标签可用 `zh-CN` 或 `en-US`。后续修订时请保留自动生成的课程 ID。
2. 在大纲中添加课节和卡片。每张卡片可以加入 Markdown 正文、本地图片、PDF、音频、视频或题目。音频和视频需要附上文字稿，视频还需要 WebVTT 字幕。
3. 填写选项、标记正确答案，并添加提示和反馈。入门学习先使用简短知识检查，再根据实际需要逐步练习回忆或应用。要每次只显示一道题，请将每道题放在单独的卡片上。还可以将题目链接回对应的讲解卡片。
4. 点击 **预览**，再点击 **打开预览**，检查内容并尝试作答。确认后点击 **导出课程**。

可在 **课程详情** 中选择填写 **课程总结要点（可选，每行一条）**。最后一张卡片的 **完成课程** 按钮将打开包含总结要点、实际练习结果和复习链接的课程总结页。0.2 权威课程包可在 `course.json` 使用 `completion.takeaways`；未填写时，阅读器会显示可用的学习目标。

作者还可以主动开启 **允许学习者下载可编辑课程副本**（默认关闭），在总结页提供可重新导入课程包编辑器的 JSON 文件。分享前请在作者审核模式检查该副本：其中包含引用的课程材料、所用题目和答案及选定的来源引文，而非登记的完整文字稿或无关文件。它不是权威作者课程包，保留权利声明，后续导出默认关闭可编辑副本分享。

每次导出默认会在 `courses/` 下创建一个新目录。如需更改保存位置，可运行 `npm run builder -- "/path/to/course-exports"`。每个导出目录包含：

| 文件 | 用途 |
| --- | --- |
| `course/` | 保留可编辑的课程包，其中包括 `course.json`、Markdown 正文和附件。如果课程含有题目，还会生成 YAML 题库。 |
| `builder-draft.json` | 用编辑器重新打开这份草稿。课程尚未完成时，可以先点击 **保存草稿**。 |
| `<course-id>.html` | 提供给学习者的单个文件，内含课程、媒体和测验逻辑。 |

可视化编辑器可打开自己生成的草稿。要重新打开权威课程包及专用组件，请使用 **从资料学习 / 打开课程包**。直接修改导出的课程源文件，不会同步回编辑器草稿。分享草稿或 HTML 前，请核对内部资料、媒体授权和内嵌的答案。

图示可先在本地渲染为所支持的图片格式（例如 PNG），并提供描述性替代文本。阅读器将本地图片内嵌到离线文件，不执行 Mermaid 代码或请求远程图示服务。

## 作者审核模式

在任一编辑器中选择 **作者审核预览**，即可无需反复完成练习而检查课程；选择 **导出测试副本**，则生成独立的 `-author-review.html` 离线文件。使用卡片选择器、**查看所有卡片**、答案及模拟作答按钮进行检查。**运行全部检查** 会验证卡片导航、内部链接、内嵌图片和空白／正确／错误作答的处理（或开放式答案自评）。检查会重置模拟作答，报告失败，并列出须人工检查的内容，例如专用组件交互及媒体播放。教学内容和视觉质量仍需作者审核。

作者审核副本仅供测试，不应提供给学习者。此模式不会生成、导入或导出学习者的练习记录。普通预览和导出保留原有学习体验。命令行用法：

```sh
npm run read -- examples/meeting meeting-author-review.html --author-review
```

## 从源文件验证并导出

安装依赖后，在工具包根目录运行：

```sh
npm run validate -- examples/astronomy
npm run read -- examples/astronomy astronomy.html
npm test
```

直接在浏览器中打开 `astronomy.html`。要导出自己的课程，请将 `examples/astronomy` 替换为含有 `course.json` 的目录。每次导出请选择新的 `.html` 路径。导出工具会验证课程包，并保留已有的输出文件。

| 示例 | 演示内容 |
| --- | --- |
| [天文课](examples/astronomy/course.json) | 阅读卡、内嵌音频、文字稿和 JSON 题库。 |
| [会议学习](examples/meeting/course.json) | 带来源的讲解、独立回忆、应用情境和参考信息。 |
| [回忆练习](examples/recall/course.json) | 可复用的 YAML 题库，含文本作答题和提示。 |
| [引导式加法](examples/guided-math/course.json) | 可交互的数位方格，并提供供其他阅读器显示的文字讲解。 |

如需逐个文件复现完整课程，请参阅[课程编写示例](spec.zh-CN.md#将-markdown-指南制作成课程)。字段定义见 [0.1 格式](schema/profile-0.1.schema.json)和 [0.2 格式](schema/profile-0.2.schema.json)的 JSON Schema。课程内容可用中文或英文编写。编辑器和参考阅读器的内置控件支持英文和简体中文。
