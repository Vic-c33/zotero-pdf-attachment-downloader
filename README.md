# Zotero PDF 附件下载器

[English](README_en.md) | **简体中文**

为 Zotero 文献条目下载并添加经过校验的 PDF 附件。目前支持 IEEE 和 arXiv。

## 功能

- 通过工具栏按钮、条目右键菜单中的 **Download PDF Attachment**，或键盘快捷键启动下载（Windows/Linux 为 `Ctrl+Alt+D`；macOS 为 `Command+Option+D`）。
- 依次处理多个选中的条目，并显示成功添加、跳过和失败的数量汇总。
- 跳过已有本地 PDF 文件的条目。下载的文件经过检查后才会添加为附件。
- 使用 IEEE Xplore 文献页面 URL、条目 Extra 字段中的 IEEE 文章编号，或匹配的 IEEE DOI 识别文献。没有可靠标识符的条目会被跳过。
- 使用 arXiv 摘要/PDF URL、`archiveID`、Extra 中的 arXiv ID，或 `10.48550/arXiv` DOI 识别预印本；显式版本号会被保留，未指定版本时下载最新版。

插件使用你已有的 IEEE 访问权限。arXiv 下载使用公开 PDF 地址。

## 使用要求

- Zotero 10.0.x。
- 具备下载目标 PDF 的网络访问条件；IEEE PDF 还需要相应访问权限，例如通过已订阅机构的网络或 VPN。
- Zotero 文献条目包含可靠的 IEEE 或 arXiv 标识符。

## 安装

从 [GitHub Releases](https://github.com/Vic-c33/zotero-pdf-attachment-downloader/releases) 下载 `.xpi` 文件。在 Zotero 中打开 **工具 → 插件 → 从文件安装插件**，选择该 XPI，并按 Zotero 的提示操作。

## 使用方法

1. 在 Zotero 文献库中选中一个或多个符合条件的条目。
2. 点击插件的工具栏按钮、在条目右键菜单中选择 **Download PDF Attachment**，或按上述快捷键。
3. 查看 Zotero 中的结果汇总。成功下载的 PDF 会作为附件出现在原条目下。

已有的 PDF 附件不会被改动。下载失败或返回的文件不是有效 PDF 时，不会创建新附件。PDF 下载的单次 HTTP 请求超时为 60 秒，文献标识解析请求的超时为 30 秒。

### 使用标签触发下载

1. 在 Zotero 的 **设置 → PDF Attachment Downloader** 勾选 **启用标签触发下载**。此开关默认关闭。
2. 给个人库中的常规文献新增 `#fetch-pdf`。手动添加或通过有写权限的外部工具添加均可。外部工具若也会寻找 PDF，请等它完成后再为缺 PDF 的条目添加标签。
3. 下载在后台串行运行。有 Zotero 主窗口时，右下角会显示进度和最终汇总。下载超时、连接失败或服务器临时错误可在当前队尾重试一次。下载成功后，插件移除请求和失败标签。条目已有本地 PDF 时，右下角提示「已跳过」，随后清除这两个标签。最终失败时，插件移除请求标签并添加 `#fetch-pdf-failed`。要重新发起下载，请再次添加 `#fetch-pdf`。

关闭功能或退出 Zotero 时，未结算的请求标签会保留。重新开启后，先移除旧请求标签并保存，再重新添加。同步可把同一个标签送到其他设备，因此同一同步库只在负责下载的客户端启用此功能。

## 当前支持范围

当前版本支持 IEEE 和 arXiv。若条目同时包含明确的 arXiv 标识和 IEEE DOI，插件优先下载 arXiv PDF。IEEE PDF 能否下载取决于你拥有的访问权限；插件无法为你提供订阅权限。

如需报告问题或请求支持其他出版商，请使用 [GitHub Issues](https://github.com/Vic-c33/zotero-pdf-attachment-downloader/issues)。

## 许可证

本项目采用 [MIT 许可证](LICENSE)。Copyright (c) 2026 Vic-c33。
