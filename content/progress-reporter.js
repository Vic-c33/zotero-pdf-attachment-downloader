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

  function defaultHeadline({ success, skipped, failed }) {
    return `PDF attachments: ${success} attached, ${skipped} skipped, ${failed} failed`;
  }

  PDFAD.ProgressReporter = class ProgressReporter {
    constructor({ Zotero, formatHeadline, formatResult } = {}) {
      this.Zotero = Zotero;
      this.formatHeadline = formatHeadline || defaultHeadline;
      this.formatResult = formatResult || (async (result) => result.code || "PDF download failed");
      this.window = new Zotero.ProgressWindow({ closeOnClick: true });
      this.items = new Map();
      this.titles = new Map();
      this.window.show();
    }

    startItem(item, { reuse = false } = {}) {
      const title = typeof item.getDisplayTitle === "function"
        ? item.getDisplayTitle()
        : String(item.id);
      const existing = reuse ? this.items.get(item.id) : null;
      const progress = existing || new this.window.ItemProgress("attachmentPDF", title);
      if (existing) existing.setText(title);
      progress.setProgress(50);
      this.items.set(item.id, progress);
      this.titles.set(item.id, title);
    }

    async completeItem(item, result) {
      const progress = this.items.get(item.id);
      if (!progress) return;
      if (result.status === "failed") progress.setError();
      else progress.setProgress(100);
      if (result.status !== "success") await this.setResultText(item, result);
    }

    async retryItem(item) {
      await this.setResultText(item, {
        messageID: "pdf-attachment-downloader-retry-queued",
        code: "Queued for one retry",
      });
    }

    async setResultText(item, result) {
      let message;
      try {
        message = await this.formatResult(result);
      } catch (_error) {
        message = result.code || "PDF download failed";
      }
      if (message) this.items.get(item.id)?.setText(`${this.titles.get(item.id)}: ${message}`);
    }

    close() {
      this.window.close();
    }

    async finish(summary) {
      let headline;
      try {
        headline = await this.formatHeadline(summary);
      } catch (_error) {
        headline = defaultHeadline(summary);
      }
      try {
        this.window.changeHeadline(headline);
      } finally {
        this.window.startCloseTimer(8000);
      }
    }
  };
})();
