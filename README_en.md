# PDF Attachment Downloader for Zotero

Manually download and attach PDFs for selected Zotero library items. This first version supports IEEE publications; the project name leaves room for other publishers in future versions.

## What it does

- Run a download from the toolbar, an item's **Download PDF Attachment** context-menu entry, or a keyboard shortcut (`Ctrl+Alt+D` on Windows/Linux; `Command+Option+D` on macOS).
- Process multiple selected items one at a time and show a summary of attached, skipped, and failed items.
- Skip an item that already has a PDF attachment. Downloaded files are checked before they are attached.
- Use an IEEE Xplore document URL, an IEEE article number in the item's Extra field, or a matching IEEE DOI to identify the article. Items without a reliable identifier are skipped.

Downloads start only when you invoke the command. The plugin does not bypass IEEE access restrictions or store institutional credentials.

## Requirements

- Zotero 10.0.x.
- Network access and permission to download the requested IEEE PDF, such as through a subscribing institution's network or VPN.
- A Zotero library item with a reliable IEEE identifier. Other publishers are not yet supported.

## Install

When the first packaged release is available, download its `.xpi` file from [GitHub Releases](https://github.com/Vic-c33/zotero-pdf-attachment-downloader/releases). In Zotero, open **Tools → Plugins → Install Plugin From File**, select the XPI, and follow Zotero's prompts.

No XPI is available from the source-code page itself. Until a Release is published, you can build one from the source using `npm run build` with Node.js 24 and PowerShell.

## Use

1. Select one or more eligible items in your Zotero library.
2. Click the plugin's toolbar button, choose **Download PDF Attachment** from an item's context menu, or press the shortcut above.
3. Review the result summary in Zotero. Successful PDFs appear as attachments under their original items.

An existing PDF attachment is left unchanged. A failed download or a response that is not a valid PDF does not create a new attachment.

## Current scope

Only IEEE is supported in version 0.1.0. Whether a PDF can be downloaded depends on the access available to you; the plugin cannot grant a subscription. Downloading is manual and does not run automatically when items are added to your library.

To report a problem or request support for another publisher, use [GitHub Issues](https://github.com/Vic-c33/zotero-pdf-attachment-downloader/issues).

## License

Licensed under the [MIT License](LICENSE). Copyright (c) 2026 Vic-c33.
