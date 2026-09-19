PDFAD.ToolbarIntegration = class ToolbarIntegration {
  constructor({ win, command, eligibility, rootURI, logger = () => {} }) {
    this.win = win;
    this.command = command;
    this.eligibility = eligibility;
    this.rootURI = rootURI;
    this.logger = logger;
    this.button = null;
    this.mounted = false;
    this.refreshRevision = 0;
    this.refresh = () => this.refreshState();
    this.onCommand = () => this.command.runSelected(this.win);
  }

  async mount() {
    if (this.mounted) return true;
    const document = this.win.document;
    const toolbar = document.getElementById("zotero-items-toolbar");
    const noteButton = document.getElementById("zotero-tb-note-add");
    if (!toolbar || !noteButton) {
      this.logger({ stage: "toolbar", code: "ANCHOR_NOT_FOUND" });
      return false;
    }

    const button = document.createXULElement
      ? document.createXULElement("toolbarbutton")
      : document.createElement("toolbarbutton");
    button.setAttribute("id", "pdf-attachment-downloader-toolbar-button");
    button.setAttribute("data-l10n-id", "pdf-attachment-downloader-toolbar-tooltip");
    button.setAttribute("class", "zotero-tb-button");
    button.style.listStyleImage = `url("${this.rootURI}skin/download-pdf.svg")`;
    button.style.fill = "currentColor";
    button.style["-moz-context-properties"] = "fill, fill-opacity";
    button.disabled = true;
    button.addEventListener("command", this.onCommand);
    noteButton.after(button);

    this.button = button;
    this.mounted = true;
    this.win.ZoteroPane.itemsView.onSelect.addListener(this.refresh);
    await this.refreshState();
    return true;
  }

  async refreshState() {
    if (!this.mounted || !this.button) return;
    const revision = ++this.refreshRevision;
    const items = Object.freeze([...this.win.ZoteroPane.getSelectedItems()]);
    try {
      const results = await Promise.all(items.map((item) => this.eligibility.evaluate(item)));
      if (!this.mounted || revision !== this.refreshRevision) return;
      this.button.disabled = !results.some((result) => result.status === "process");
    } catch (_error) {
      if (!this.mounted || revision !== this.refreshRevision) return;
      this.button.disabled = true;
      this.logger({ stage: "toolbar", code: "REFRESH_FAILED" });
    }
  }

  unmount() {
    if (!this.mounted) return;
    this.mounted = false;
    this.refreshRevision += 1;
    this.win.ZoteroPane.itemsView.onSelect.removeListener(this.refresh);
    this.button.removeEventListener("command", this.onCommand);
    this.button.remove();
    this.button = null;
  }
};
