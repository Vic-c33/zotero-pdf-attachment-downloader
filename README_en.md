# PDF Attachment Downloader for Zotero

**English** | [简体中文](README.md)

Download and attach validated PDFs for Zotero items. IEEE and arXiv are currently supported.

## What it does

- Run a download from the toolbar, an item's **Download PDF Attachment** context-menu entry, or a keyboard shortcut (`Ctrl+Alt+D` on Windows/Linux; `Command+Option+D` on macOS).
- Process multiple selected items one at a time and show a summary of attached, skipped, and failed items.
- Skip items with an existing local PDF file. Downloaded files are checked before they are attached.
- Use an IEEE Xplore document URL, an IEEE article number in the item's Extra field, or a matching IEEE DOI to identify the article. Items without a reliable identifier are skipped.
- Use an arXiv abstract/PDF URL, `archiveID`, an arXiv ID in Extra, or a `10.48550/arXiv` DOI to identify a preprint. Explicit versions are preserved; an unversioned ID downloads the latest version.

The plugin uses your existing IEEE access. arXiv downloads use public PDF URLs.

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

An existing PDF attachment is left unchanged. A failed download or a response that is not a valid PDF does not create a new attachment. The timeout for each PDF download HTTP request is 60 seconds. Identifier lookup requests time out after 30 seconds.

### Download with a tag

1. In **Zotero Settings → PDF Attachment Downloader**, select **Enable tag-triggered downloads**. This setting is off by default.
2. Add `#fetch-pdf` to a regular item in My Library, either manually or with an external tool that has write access. If that tool also looks for PDFs, let it finish before tagging items that still need one.
3. Downloads run one at a time in the background. When the Zotero main window is available, a popup at the lower right shows progress and the final summary. A timeout, connection failure, or temporary server error can be retried once at the back of the current queue. After a successful download, the plugin clears both status tags. If a local PDF already exists, the popup shows that the item was skipped before the plugin clears both tags. After a final failure, the plugin removes the request tag and adds `#fetch-pdf-failed`. Add `#fetch-pdf` again to submit a new request.

Turning the setting off or exiting Zotero leaves unfinished requests tagged. After re-enabling, remove the old request tag and save the item before adding it again. Sync can deliver the same tag to another device. For a synced library, enable the feature on the client that will download the PDFs.

## Current scope

The current version supports IEEE and arXiv. If an item has both explicit arXiv evidence and an IEEE DOI, the plugin prefers the arXiv PDF. IEEE availability depends on the access available to you; the plugin cannot grant a subscription.

To report a problem or request support for another publisher, use [GitHub Issues](https://github.com/Vic-c33/zotero-pdf-attachment-downloader/issues).

## License

Licensed under the [MIT License](LICENSE). Copyright (c) 2026 Vic-c33.
