(() => {
  const resultMessageIDs = Object.freeze({
    EXISTING_PDF: "pdf-attachment-downloader-existing-pdf",
    INELIGIBLE_ITEM: "pdf-attachment-downloader-item-not-eligible",
    READ_ONLY_LIBRARY: "pdf-attachment-downloader-item-not-eligible",
    NO_PROVIDER: "pdf-attachment-downloader-missing-identifier",
    MISSING_IDENTIFIER: "pdf-attachment-downloader-missing-identifier",
    IDENTIFIER_RESOLUTION_FAILED: "pdf-attachment-downloader-identifier-resolution-failed",
    SESSION_NOT_ESTABLISHED: "pdf-attachment-downloader-session-not-established",
    NETWORK_REQUIRED: "pdf-attachment-downloader-network-required",
    HTTP_ERROR: "pdf-attachment-downloader-download-failed",
    HTML_RESPONSE: "pdf-attachment-downloader-download-failed",
    INVALID_PDF: "pdf-attachment-downloader-invalid-pdf",
    ATTACHMENT_IMPORT_FAILED: "pdf-attachment-downloader-attachment-failed",
    CANCELLED: "pdf-attachment-downloader-cancelled",
  });

  PDFAD.resultMessageID = function resultMessageID(code) {
    return resultMessageIDs[code] || "pdf-attachment-downloader-download-failed";
  };

  PDFAD.ProgressReporter = class ProgressReporter {
    constructor({ Zotero, formatHeadline, formatResult } = {}) {
      this.Zotero = Zotero;
      this.formatHeadline = formatHeadline || ((summary) =>
        `PDF attachments: ${summary.success} attached, ${summary.skipped} skipped, ${summary.failed} failed`);
      this.formatResult = formatResult || (async (result) => result.code || "PDF download failed");
      this.window = new Zotero.ProgressWindow({ closeOnClick: false });
      this.items = new Map();
      this.titles = new Map();
      this.window.show();
    }

    startItem(item) {
      const title = typeof item.getDisplayTitle === "function"
        ? item.getDisplayTitle()
        : String(item.id);
      const progress = new this.window.ItemProgress("attachmentPDF", title);
      progress.setProgress(50);
      this.items.set(item.id, progress);
      this.titles.set(item.id, title);
    }

    async completeItem(item, result) {
      const progress = this.items.get(item.id);
      if (!progress) return;
      if (result.status === "failed") progress.setError();
      else progress.setProgress(100);
      if (result.status !== "success") {
        let message;
        try {
          message = await this.formatResult(result);
        } catch (_error) {
          message = result.code || "PDF download failed";
        }
        if (message) progress.setText(`${this.titles.get(item.id)} — ${message}`);
      }
    }

    async finish(summary) {
      const headline = await this.formatHeadline(summary);
      this.window.changeHeadline(headline);
      this.window.startCloseTimer(8000);
    }
  };
})();
