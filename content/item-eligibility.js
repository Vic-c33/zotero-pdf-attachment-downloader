PDFAD.ItemEligibility = class ItemEligibility {
  constructor({ getLibrary, getItems }) {
    this.getLibrary = getLibrary;
    this.getItems = getItems;
  }

  quickCheck(item) {
    if (!this.isEligibleItemType(item)) return false;
    const library = this.getLibrary(item.libraryID);
    return Boolean(library && library.editable);
  }

  async evaluate(item) {
    if (!this.isEligibleItemType(item)) {
      return { status: "failed", code: PDFAD.ResultCode.INELIGIBLE_ITEM };
    }

    const library = this.getLibrary(item.libraryID);
    if (!library || !library.editable) {
      return { status: "failed", code: PDFAD.ResultCode.READ_ONLY_LIBRARY };
    }

    const attachmentIDs = item.getAttachments();
    const attachments = await this.getItems(attachmentIDs);
    for (const attachment of attachments) {
      if (
        attachment &&
        typeof attachment.isPDFAttachment === "function" &&
        attachment.isPDFAttachment() &&
        (await attachment.fileExists())
      ) {
        return { status: "skipped", code: PDFAD.ResultCode.EXISTING_PDF };
      }
    }

    return { status: "process", code: null };
  }

  isEligibleItemType(item) {
    return Boolean(
      item &&
        typeof item.isRegularItem === "function" &&
        item.isRegularItem() &&
        typeof item.isTopLevelItem === "function" &&
        item.isTopLevelItem() &&
        !item.deleted,
    );
  }
};
