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
      } catch (_error) {
        this.logger({
          stage: "cleanup",
          code: "SESSION_CLEANUP_FAILED",
        });
      }
      try {
        await this.tempFiles.dispose();
      } catch (_error) {
        this.logger({
          stage: "cleanup",
          code: "TEMP_DIRECTORY_CLEANUP_FAILED",
        });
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
      if (this.cancelled) {
        throw new PDFAD.PluginError("Download cancelled", {
          code: PDFAD.ResultCode.CANCELLED,
          stage: "download",
        });
      }
      download = await this.fetcher.download(candidate);
      if (this.cancelled) {
        throw new PDFAD.PluginError("Download cancelled", {
          code: PDFAD.ResultCode.CANCELLED,
          stage: "download",
        });
      }
      this.validator.validate(download);
      item = await this.Zotero.Items.getAsync(itemID);
      const finalEligibility = await this.eligibility.evaluate(item);
      if (finalEligibility.status !== "process") {
        const result = {
          itemID,
          status: finalEligibility.status,
          code: finalEligibility.code,
        };
        await this.reporter.completeItem(item, result);
        return result;
      }
      if (this.cancelled) {
        throw new PDFAD.PluginError("Download cancelled", {
          code: PDFAD.ResultCode.CANCELLED,
          stage: "attachment",
        });
      }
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
      if (provider && typeof provider.describeFailure === "function") {
        try {
          const messageID = provider.describeFailure(error);
          if (messageID) result.messageID = messageID;
        } catch (_error) {
          // Keep the stable result code when provider-specific presentation fails.
        }
      }
      this.logger({
        stage: error && error.stage,
        itemID,
        providerID: provider && provider.id,
        code,
      });
      if (item) await this.reporter.completeItem(item, result);
      return result;
    } finally {
      if (download && download.path) {
        try {
          await this.tempFiles.remove(download.path);
        } catch (_error) {
          this.logger({
            stage: "cleanup",
            itemID,
            providerID: provider && provider.id,
            code: "TEMP_FILE_CLEANUP_FAILED",
          });
        }
      }
    }
  }

  cancel() {
    if (this.cancelled) return;
    this.cancelled = true;
    this.fetcher.cancelAll();
  }
};
