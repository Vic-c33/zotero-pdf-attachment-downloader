# AGENTS.md

本文件用于指导在本仓库工作的编码代理。保持内容简洁、可由当前代码验证；功能或开发流程变化时同步更新。用户在当前任务中的明确要求优先。

## 沟通与工作范围

- 默认使用中文沟通，除非用户要求其他语言。保留代码中的英文标识符。
- 先查看 `git status` 和相关源码；保留用户已有改动，只修改任务涉及的文件。
- 用户要求只讨论方案时，先说明范围、验证方式和回退点，获得执行授权后再修改。
- 本项目是独立 Zotero 插件；不要顺带修改相邻仓库或 Zotero Connector。
- 未经明确授权，不合并分支、推送、创建 Tag/Release、改写历史或清理保留的工作树。已有授权无需重复询问。

## 项目与目录

- 产品名：PDF Attachment Downloader；npm 包名：`zotero-pdf-attachment-downloader`。本地目录名不代表仅支持 IEEE。
- 兼容范围以 `manifest.json` 为准，当前为 Zotero 10.0.x；当前实现 IEEE 与 arXiv provider。
- `bootstrap.js`、`content/plugin.js`：插件入口和脚本加载顺序。
- `content/lifecycle.js`：依赖组装、provider 显式注册、窗口挂载及关闭清理。
- `content/providers/`：来源识别、候选 PDF 解析及来源特定错误说明。
- `content/queue.js`、`sessioned-fetcher.js`、`pdf-validator.js`、`attachment-importer.js`：串行队列、请求、验证和附件导入。
- `content/tag-trigger.js`：标签事件过滤、开关及状态写回。`content/ui/`、`content/preferences.xhtml`、`locale/`、`skin/`：界面入口、偏好页、中英文 Fluent 文案及图标/第三方许可。
- `test/unit/`、`test/integration/`：Node.js 测试及模拟 Zotero 环境；`test/helpers/` 提供脚本加载和测试替身。
- `scripts/`：PowerShell 构建与包检查；`dist/` 和 `.test-tmp/` 为忽略的生成目录。
- `README.md`、`README_en.md` 是公开用户文档，功能、使用方法和限制应语义一致。
- `docs/` 被主仓库忽略，可能存在独立的本地 Git 仓库。不得强制加入主仓库、转成 submodule 或发布其内容。公开克隆没有该目录也应能够开发、测试和构建；本地历史文档可能过时，须对照源码。

## 必须保持的行为

- 下载来自显式的手动命令或用户开启功能后新增的个人库 `#fetch-pdf` 标签。工具栏、右键菜单、快捷键和标签入口共用串行调度。保持防重复运行、输入框快捷键保护和下载取消能力。
- 跳过已有且文件实际存在的 PDF 附件，不覆盖已有附件；导入前重新检查条目资格，避免处理过程中产生重复附件。
- 只依据可靠标识符选择来源；保留严格解析、标识冲突处理和显式 arXiv 版本。不要猜测文章编号或根据标题模糊匹配后直接下载。
- provider 按注册优先级匹配；当前 arXiv 为 200、IEEE 为 100。匹配来源失败后不自动换另一 provider。
- 共享下载器通过 `Zotero.HTTP.request()` 和临时 Cookie context 请求，保留 `userContextId`、超时和取消处理。不要未经验证改成匿名请求、HiddenBrowser 或另一下载通道。
- HTTP 成功不等于 PDF 有效。保留响应及落盘文件的 `%PDF-`、大小一致性、最低大小、HTML/登录页检测；验证通过后才导入附件。
- 取消必须阻止后续下载和导入；失败时清理临时文件和会话，附件元数据保存失败时尝试回滚。一个清理步骤失败不得阻止其余清理。
- 不绕过访问控制，不保存机构账号、密码或长期 Cookie；不向源码、测试、公开日志写入凭据、完整会话数据或私人文献库内容。

## 实现约定

- 运行时代码使用普通 JavaScript，经 Zotero `loadSubScript` 加载到共享 `PDFAD` 命名空间；不要直接引入 Node.js API 或改成 ES module 加载方式。
- 保持现有模块边界和显式加载/注册，不为简单扩展加入自动发现框架。新增依赖或改变打包工具链前先说明必要性并取得授权。
- provider 必须实现非空 `id`、`match(item)`、`resolve(item, session)` 和 `describeFailure(error)`。
- 下载候选包含 `providerID`、`sourceURL`、`attachmentTitle` 和声明式 `request`；请求字段与共享下载器约定保持一致。来源特定逻辑放在 provider 内，共享验证和导入保持来源无关。
- 新增 provider 时同步修改 `content/plugin.js` 的加载列表、`content/lifecycle.js` 的注册及相关测试中的显式脚本列表，并覆盖识别、冲突、候选请求和失败路径。
- 用户可见文案同步更新 `locale/zh-CN/` 与 `locale/en-US/`；Fluent 菜单标签使用 `.label`，避免破坏菜单图标结构。
- 保留 `skin/download-pdf.svg` 的引用路径及第三方署名/许可证。Zotero 的 `context-fill` 图标在普通浏览器中的显示不能代替宿主验证。

## 验证

在仓库根目录运行。开发测试基线为 Node.js 24，构建需要 PowerShell；当前无 npm 依赖，通常无需先运行 `npm install`。

```powershell
npm test
npm run build
npm run check-package
git diff --check
```

- 修改运行时代码后运行相关测试及完整 `npm test`；涉及入口、资源、manifest 或构建脚本时，另运行 build 和 check-package。仅修改文档时核对事实、链接及 diff 即可。
- 构建输出为 `dist/pdf-attachment-downloader-<manifest.version>.xpi`。包根白名单为 `manifest.json`、`bootstrap.js`、`LICENSE`、`content/`、`locale/` 和 `skin/`；保持 UTF-8/LF、稳定时间戳及 ZIP 正斜杠路径，不将本文件或开发资料加入 XPI。
- Node.js 测试使用模拟环境，不能证明真实 Zotero 下载或机构访问成功。报告时区分自动测试、包检查、真实宿主测试与尚未验证的情况。
- 任何需要在 Zotero 图形界面中进行的操作（包括安装或更新 XPI、点击界面测试功能，以及通过“工具 → 开发者 → Run JavaScript”执行脚本），必须先提示用户，提供操作步骤、待执行脚本和观察要点，并交由用户亲自完成；代理不得自行操作，包括使用 Computer Use、鼠标/键盘模拟、UI 自动化或其他工具代为执行。此规定适用于日常和专用测试 profile；一般开发或测试授权不代表授权代理操作 Zotero 界面。
- 生命周期、UI 或真实下载验收由用户在专用 Zotero profile 和独立数据目录中执行；代理根据用户提供的结果或日志继续分析，不自行操作日常文献库。
- 网络问题先依据新日志定位解析、请求、验证或导入阶段，并进行同条目的受控对照。不要以重装、修改认证配置或关闭 TLS 校验代替诊断。
- 若 Windows 沙箱明确阻止命令启动，不反复重试；说明失败点。在工具支持且允许提权时，请求授权后仅重跑失败命令；工具不允许提权时说明限制，不绕过权限机制。

## 发布与交付

- `AGENTS.md` 是可公开的项目约定，应由主仓库跟踪；个人机器设置和临时任务状态留在仓库外。
- 发布前核对 `package.json`、`manifest.json`、Tag、Release 和 `updates.json` 的版本关系；保持插件 ID 不变，确保更新链接和 `sha256:` 哈希指向实际发布的 XPI。
- 首次采用带 Release 的第三方源码并准备安装、修改或打包时，先核对 origin/upstream、默认/公开分支、源码提交、版本、Tag、Release 日期和更新日志。若发布物明显无法由公开源码解释，先告知并确认源码基线；固定提交或自维护项目可跳过此项。
- 交付时简要说明修改内容、验证结果及剩余限制；不要将模拟测试或一次手动成功描述为完整运行验收。
