PDFAD.DownloadQueue = class DownloadQueue {
  constructor({
    Zotero,
    eligibility,
    providers,
    fetcher,
    validator,
    importer,
    tempFiles,
    reporter,
    logger = () => {},
  }) {
    this.Zotero = Zotero;
    this.eligibility = eligibility;
    this.providers = providers;
    this.fetcher = fetcher;
    this.validator = validator;
    this.importer = importer;
    this.tempFiles = tempFiles;
    this.reporter = reporter;
    this.logger = logger;
    this.cancelled = false;
  }

  async run(itemIDs) {
    const results = [];
    try {
      for (const itemID of itemIDs) {
        if (this.cancelled) {
          results.push({ itemID, status: "failed", code: PDFAD.ResultCode.CANCELLED });
          continue;
        }
        results.push(await this.processItem(itemID));
      }
      return results;
    } finally {
      try {
        await this.fetcher.dispose();
      } finally {
        await this.tempFiles.dispose();
      }
    }
  }

  async processItem(itemID) {
    let item;
    let provider;
    let download;
    try {
      item = await this.Zotero.Items.getAsync(itemID);
      this.reporter.startItem(item);

      const eligibility = await this.eligibility.evaluate(item);
      if (eligibility.status !== "process") {
        const result = { itemID, status: eligibility.status, code: eligibility.code };
        await this.reporter.completeItem(item, result);
        return result;
      }

      provider = this.providers.find(item);
      if (!provider) {
        const result = {
          itemID,
          status: "failed",
          code: PDFAD.ResultCode.NO_PROVIDER,
        };
        await this.reporter.completeItem(item, result);
        return result;
      }

      const candidate = await provider.resolve(item, this.fetcher);
      download = await this.fetcher.download(candidate);
      this.validator.validate(download);
      const attachment = await this.importer.importValidated({
        parentItem: item,
        candidate,
        download,
      });
      const result = {
        itemID,
        status: "success",
        code: PDFAD.ResultCode.ATTACHED,
        attachmentID: attachment.id,
      };
      await this.reporter.completeItem(item, result);
      return result;
    } catch (error) {
      const code = this.cancelled
        ? PDFAD.ResultCode.CANCELLED
        : error && error.code
          ? error.code
          : PDFAD.ResultCode.HTTP_ERROR;
      const result = { itemID, status: "failed", code };
      this.logger({
        stage: error && error.stage,
        itemID,
        providerID: provider && provider.id,
        code,
      });
      if (item) await this.reporter.completeItem(item, result);
      return result;
    } finally {
      if (download && download.path) await this.tempFiles.remove(download.path);
    }
  }

  cancel() {
    if (this.cancelled) return;
    this.cancelled = true;
    this.fetcher.cancelAll();
  }
};
