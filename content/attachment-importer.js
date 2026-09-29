(() => {
  function attachmentTitle(candidate) {
    const title = candidate && typeof candidate.attachmentTitle === "string"
      ? candidate.attachmentTitle.trim()
      : "";
    return title || "Full Text PDF";
  }

  function isValidatedInput({ parentItem, candidate, download } = {}) {
    if (!parentItem || parentItem.id === undefined || parentItem.id === null) return false;
    if (!candidate || typeof candidate.sourceURL !== "string" || !candidate.sourceURL) return false;
    try {
      const sourceURL = new URL(candidate.sourceURL);
      if (sourceURL.protocol !== "https:") return false;
    } catch (_error) {
      return false;
    }
    return Boolean(
      download &&
        typeof download.path === "string" &&
        download.path &&
        download.status === 200 &&
        typeof download.responseMagic === "string" &&
        download.responseMagic.startsWith("%PDF-") &&
        typeof download.fileMagic === "string" &&
        download.fileMagic.startsWith("%PDF-") &&
        Number.isFinite(download.responseBytes) &&
        Number.isFinite(download.fileBytes) &&
        download.responseBytes === download.fileBytes &&
        download.fileBytes >= 10000,
    );
  }

  function importError(message, cause, parentItem, candidate) {
    return new PDFAD.PluginError(message, {
      code: PDFAD.ResultCode.ATTACHMENT_IMPORT_FAILED,
      stage: "attachment",
      cause,
      details: {
        itemID: parentItem && parentItem.id,
        providerID: candidate && candidate.providerID,
      },
    });
  }

  PDFAD.AttachmentImporter = class AttachmentImporter {
    constructor({ Zotero }) {
      this.Zotero = Zotero;
    }

    async importValidated(input) {
      const { parentItem, candidate, download } = input || {};
      if (!isValidatedInput(input)) {
        throw importError(
          "Refusing to import an unvalidated PDF",
          new TypeError("Invalid attachment import input"),
          parentItem,
          candidate,
        );
      }

      const title = attachmentTitle(candidate);
      const fileBaseName = this.Zotero.Attachments.getFileBaseNameFromItem(parentItem, {
        attachmentTitle: title,
      });

      let attachment;
      try {
        attachment = await this.Zotero.Attachments.importFromFile({
          file: download.path,
          parentItemID: parentItem.id,
          title,
          fileBaseName,
          contentType: "application/pdf",
          moveFile: true,
        });
        if (!attachment) throw new Error("Zotero did not return an imported attachment");
      } catch (cause) {
        throw importError("PDF attachment import failed", cause, parentItem, candidate);
      }

      try {
        attachment.setField("url", candidate.sourceURL);
        await attachment.saveTx();
      } catch (cause) {
        try {
          await attachment.eraseTx();
        } catch (_rollbackError) {
          // Preserve the original save failure while still attempting rollback.
        }
        throw importError("PDF attachment metadata save failed", cause, parentItem, candidate);
      }

      return attachment;
    }
  };
})();
