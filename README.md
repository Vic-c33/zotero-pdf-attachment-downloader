# Zotero PDF 附件下载器

[English](README_en.md) | **简体中文**

为选中的 Zotero 文献条目手动下载并添加 PDF 附件。目前支持 IEEE 和 arXiv。

## 功能

- 通过工具栏按钮、条目右键菜单中的 **Download PDF Attachment**，或键盘快捷键启动下载（Windows/Linux 为 `Ctrl+Alt+D`；macOS 为 `Command+Option+D`）。
- 依次处理多个选中的条目，并显示成功添加、跳过和失败的数量汇总。
- 跳过已有 PDF 附件的条目。下载的文件经过检查后才会添加为附件。
- 使用 IEEE Xplore 文献页面 URL、条目 Extra 字段中的 IEEE 文章编号，或匹配的 IEEE DOI 识别文献。没有可靠标识符的条目会被跳过。
- 使用 arXiv 摘要/PDF URL、`archiveID`、Extra 中的 arXiv ID，或 `10.48550/arXiv` DOI 识别预印本；显式版本号会被保留，未指定版本时下载最新版。

只有你主动运行命令时才会开始下载。插件不会绕过 IEEE 的访问限制，也不会保存机构账户凭据。arXiv 下载使用公开 PDF 地址。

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

已有的 PDF 附件不会被改动。下载失败或返回的文件不是有效 PDF 时，不会创建新附件。

## 当前支持范围

当前版本支持 IEEE 和 arXiv。若条目同时包含明确的 arXiv 标识和 IEEE DOI，插件优先下载 arXiv PDF。IEEE PDF 能否下载取决于你拥有的访问权限；插件无法为你提供订阅权限。下载只能手动触发，不会在文献条目加入文献库时自动运行。

如需报告问题或请求支持其他出版商，请使用 [GitHub Issues](https://github.com/Vic-c33/zotero-pdf-attachment-downloader/issues)。

## 许可证

本项目采用 [MIT 许可证](LICENSE)。Copyright (c) 2026 Vic-c33。
