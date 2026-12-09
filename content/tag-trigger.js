(() => {
  const enabledPref = "extensions.zotero.pdf-attachment-downloader.tagTrigger.enabled";
  const requestTag = "#fetch-pdf";
  const failedTag = "#fetch-pdf-failed";

  PDFAD.TagTrigger = class TagTrigger {
    constructor({ Zotero, pluginID, command, eligibility, logger }) {
      this.Zotero = Zotero;
      this.pluginID = pluginID;
      this.command = command;
      this.eligibility = eligibility;
      this.logger = logger;
      this.observerID = null;
    }

    async startup() {
      const { Prefs, PreferencePanes } = this.Zotero;
      this.paneID = await PreferencePanes.register({
        pluginID: this.pluginID,
        src: "content/preferences.xhtml",
      });
      this.prefObserver = Prefs.registerObserver(enabledPref, () => this.updateObserver(), true);
      this.updateObserver();
    }

    updateObserver() {
      const { Prefs, Notifier } = this.Zotero;
      if (Prefs.get(enabledPref, true) === true) {
        if (this.observerID === null) {
          this.observerID = Notifier.registerObserver(this, ["item-tag"], "pdfad-tag-trigger");
        }
      } else {
        this.stopObserver();
      }
    }

    notify(event, type, ids, extraData) {
      if (this.observerID === null || event !== "add" || type !== "item-tag") return;
      if (!Array.isArray(ids)) return;

      const libraryID = this.Zotero.Libraries.userLibraryID;
      for (const id of ids) {
        if (typeof id !== "string") continue;
        const entry = extraData?.[id];
        if (entry?.tag !== requestTag || entry.type !== 0 || entry.libraryID !== libraryID) continue;
        const match = /^([1-9]\d*)-[1-9]\d*$/.exec(id);
        const itemID = match?.[0] === id ? Number(match[1]) : NaN;
        if (Number.isSafeInteger(itemID)) this.command.enqueueTag(itemID, this);
      }
    }

    isRequested(item) {
      return this.observerID !== null
        && item?.libraryID === this.Zotero.Libraries.userLibraryID
        && this.eligibility.quickCheck(item)
        && item.getTagType(requestTag) === 0;
    }

    async settle(itemID, result, isActive) {
      const { ResultCode } = PDFAD;
      const success = result.code === ResultCode.ATTACHED || result.code === ResultCode.EXISTING_PDF;
      const failed = result.status === "failed" && ![
        ResultCode.CANCELLED, ResultCode.INELIGIBLE_ITEM, ResultCode.READ_ONLY_LIBRARY,
      ].includes(result.code);
      if (!success && !failed) return;

      const { DB, Items } = this.Zotero;
      let updatedItem;
      try {
        await DB.executeTransaction(async () => {
          const item = await Items.getAsync(itemID);
          if (!isActive() || !this.isRequested(item)) return;
          if (item.hasChanged()) {
            this.logger({ stage: "tag-save", itemID, code: "TAG_ITEM_DIRTY" });
            return;
          }
          updatedItem = item;
          item.removeTag(requestTag);
          if (success) item.removeTag(failedTag);
          else item.addTag(failedTag);
          await item.save({ errorHandler: () => {} });
        });
      } catch (_error) {
        this.logger({ stage: "tag-save", itemID, code: "TAG_SAVE_FAILED" });
        // Zotero can reload an item inside save(), before the outer rollback.
        if (updatedItem && !updatedItem.hasChanged()) {
          try {
            await updatedItem.reload(["primaryData", "tags"], true);
          } catch (_reloadError) {
            this.logger({ stage: "tag-save", itemID, code: "TAG_CACHE_REFRESH_FAILED" });
          }
        }
      }
    }

    stopObserver() {
      if (this.observerID === null) return;
      const id = this.observerID;
      this.observerID = null;
      try {
        this.Zotero.Notifier.unregisterObserver(id);
      } finally {
        this.command.stopTagJobs();
      }
    }

    shutdown() {
      try {
        if (this.prefObserver != null) this.Zotero.Prefs.unregisterObserver(this.prefObserver);
      } finally {
        try {
          this.stopObserver();
        } finally {
          if (this.paneID != null) this.Zotero.PreferencePanes.unregister(this.paneID);
        }
      }
    }
  };
})();
