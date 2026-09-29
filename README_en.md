# PDF Attachment Downloader for Zotero

**English** | [简体中文](README.md)

Manually download and attach PDFs for selected Zotero library items. IEEE and arXiv are currently supported.

## What it does

- Run a download from the toolbar, an item's **Download PDF Attachment** context-menu entry, or a keyboard shortcut (`Ctrl+Alt+D` on Windows/Linux; `Command+Option+D` on macOS).
- Process multiple selected items one at a time and show a summary of attached, skipped, and failed items.
- Skip an item that already has a PDF attachment. Downloaded files are checked before they are attached.
- Use an IEEE Xplore document URL, an IEEE article number in the item's Extra field, or a matching IEEE DOI to identify the article. Items without a reliable identifier are skipped.
- Use an arXiv abstract/PDF URL, `archiveID`, an arXiv ID in Extra, or a `10.48550/arXiv` DOI to identify a preprint. Explicit versions are preserved; an unversioned ID downloads the latest version.

Downloads start only when you invoke the command. The plugin does not bypass IEEE access restrictions or store institutional credentials. arXiv downloads use public PDF URLs.

## Requirements

- Zotero 10.0.x.
- Network access to the requested PDF. IEEE PDFs also require the relevant access permission, such as through a subscribing institution's network or VPN.
- A Zotero library item with a reliable IEEE or arXiv identifier.

## Install

Download the `.xpi` file from [GitHub Releases](https://github.com/Vic-c33/zotero-pdf-attachment-downloader/releases). In Zotero, open **Tools → Plugins → Install Plugin From File**, select the XPI, and follow Zotero's prompts.

## Use

1. Select one or more eligible items in your Zotero library.
2. Click the plugin's toolbar button, choose **Download PDF Attachment** from an item's context menu, or press the shortcut above.
3. Review the result summary in Zotero. Successful PDFs appear as attachments under their original items.

An existing PDF attachment is left unchanged. A failed download or a response that is not a valid PDF does not create a new attachment.

## Current scope

The current version supports IEEE and arXiv. If an item has both explicit arXiv evidence and an IEEE DOI, the plugin prefers the arXiv PDF. IEEE availability depends on the access available to you; the plugin cannot grant a subscription. Downloading is manual and does not run automatically when items are added to your library.

To report a problem or request support for another publisher, use [GitHub Issues](https://github.com/Vic-c33/zotero-pdf-attachment-downloader/issues).

## License

Licensed under the [MIT License](LICENSE). Copyright (c) 2026 Vic-c33.
