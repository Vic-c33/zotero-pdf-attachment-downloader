PDFAD.ProgressReporter = class ProgressReporter {
  constructor({ Zotero, formatHeadline } = {}) {
    this.Zotero = Zotero;
    this.formatHeadline = formatHeadline || ((summary) =>
      `PDF attachments: ${summary.success} attached, ${summary.skipped} skipped, ${summary.failed} failed`);
    this.window = new Zotero.ProgressWindow({ closeOnClick: false });
    this.items = new Map();
    this.window.show();
  }

  startItem(item) {
    const title = typeof item.getDisplayTitle === "function"
      ? item.getDisplayTitle()
      : String(item.id);
    const progress = new this.window.ItemProgress("attachmentPDF", title);
    progress.setProgress(50);
    this.items.set(item.id, progress);
  }

  completeItem(item, result) {
    const progress = this.items.get(item.id);
    if (!progress) return;
    if (result.status === "failed") progress.setError();
    else progress.setProgress(100);
  }

  async finish(summary) {
    const headline = await this.formatHeadline(summary);
    this.window.changeHeadline(headline);
    this.window.startCloseTimer(8000);
  }
};
