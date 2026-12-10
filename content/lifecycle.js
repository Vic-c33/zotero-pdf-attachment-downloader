PDFAD.PluginLifecycle = class PluginLifecycle {
  constructor(context) {
    this.context = context;
    this.windows = new Map();
    this.started = false;
    this.command = null;
    this.tagTrigger = null;
    this.contextMenu = null;
    this.eligibility = null;
    this.providers = null;
  }

  async startup() {
    if (this.started) return;
    const { id, Zotero, IOUtils, PathUtils, rootURI } = this.context;
    const logger = (entry) => {
      if (typeof Zotero.debug === "function") Zotero.debug(`[PDFAD] ${JSON.stringify(entry)}`);
    };

    this.eligibility = new PDFAD.ItemEligibility({
      getLibrary: (libraryID) => Zotero.Libraries.get(libraryID),
      getItems: (itemIDs) => Zotero.Items.getAsync(itemIDs),
    });
    this.providers = new PDFAD.ProviderRegistry();
    this.providers.register(new PDFAD.ArxivProvider(), 200);
    this.providers.register(new PDFAD.IEEEProvider(), 100);

    const reporterFactory = (win) => new PDFAD.ProgressReporter({
      Zotero,
      formatHeadline: win && win.document.l10n
        ? (summary) => win.document.l10n.formatValue(
          "pdf-attachment-downloader-summary-counts",
          {
            success: summary.success,
            skipped: summary.skipped,
            failed: summary.failed,
          },
        )
        : undefined,
      formatResult: win && win.document.l10n
        ? (result) => win.document.l10n.formatValue(
          result.messageID || PDFAD.resultMessageID(result.code),
        )
        : undefined,
    });
    this.command = new PDFAD.DownloadCommand({
      nextTurn: () => Zotero.Promise.delay(0),
      logger,
      reporterFactory,
      tagReporterFactory: () => {
        const win = Zotero.getMainWindow();
        return win && !win.closed ? reporterFactory(win) : null;
      },
      queueFactory: ({ reporter }) => {
        const tempFiles = new PDFAD.TempFileManager({ io: IOUtils, pathUtils: PathUtils });
        const fetcher = new PDFAD.SessionedFetcher({
          http: Zotero.HTTP,
          io: IOUtils,
          tempFiles,
        });
        return new PDFAD.DownloadQueue({
          Zotero,
          eligibility: this.eligibility,
          providers: this.providers,
          fetcher,
          validator: new PDFAD.PDFValidator(),
          importer: new PDFAD.AttachmentImporter({ Zotero }),
          tempFiles,
          reporter,
          logger,
        });
      },
    });
    this.contextMenu = new PDFAD.ContextMenuIntegration({
      Zotero,
      command: this.command,
      eligibility: this.eligibility,
      rootURI,
    });
    this.contextMenu.mount();
    this.tagTrigger = new PDFAD.TagTrigger({
      Zotero, pluginID: id, command: this.command, eligibility: this.eligibility, logger,
    });
    this.started = true;
    try {
      await this.tagTrigger.startup();
    } catch (error) {
      await this.shutdown();
      throw error;
    }
  }

  async addToWindow(win) {
    if (!win || this.windows.has(win)) return;
    if (!this.started) await this.startup();
    win.MozXULElement.insertFTLIfNeeded("pdf-attachment-downloader.ftl");

    const logger = (entry) => {
      if (typeof this.context.Zotero.debug === "function") {
        this.context.Zotero.debug(`[PDFAD] ${JSON.stringify(entry)}`);
      }
    };
    const toolbar = new PDFAD.ToolbarIntegration({
      win,
      command: this.command,
      eligibility: this.eligibility,
      rootURI: this.context.rootURI,
      logger,
    });
    const shortcut = new PDFAD.ShortcutIntegration({ win, command: this.command });
    this.windows.set(win, { toolbar, shortcut });

    try {
      await toolbar.mount();
    } catch (_error) {
      logger({ stage: "toolbar", code: "MOUNT_FAILED" });
    }
    shortcut.mount();
  }

  async removeFromWindow(win) {
    const integrations = this.windows.get(win);
    if (!integrations) return;
    let firstError = null;
    const attempt = (operation) => {
      try {
        operation();
      } catch (error) {
        if (!firstError) firstError = error;
      }
    };
    attempt(() => integrations.toolbar.unmount());
    attempt(() => integrations.shortcut.unmount());
    for (const link of win.document.querySelectorAll("link[rel='localization']")) {
      if (link.getAttribute("href") === "pdf-attachment-downloader.ftl") {
        attempt(() => link.remove());
      }
    }
    this.windows.delete(win);
    if (firstError) throw firstError;
  }

  async shutdown() {
    if (!this.started) return;
    let firstError = null;
    const attempt = async (operation) => {
      try {
        await operation();
      } catch (error) {
        if (!firstError) firstError = error;
      }
    };
    const stopTagTrigger = attempt(() => this.tagTrigger.shutdown());
    await attempt(() => this.command.shutdown());
    await stopTagTrigger;
    for (const win of [...this.windows.keys()]) {
      await attempt(() => this.removeFromWindow(win));
    }
    await attempt(() => this.contextMenu.unmount());
    this.command = null;
    this.tagTrigger = null;
    this.contextMenu = null;
    this.eligibility = null;
    this.providers = null;
    this.started = false;
    if (firstError) throw firstError;
  }
};
