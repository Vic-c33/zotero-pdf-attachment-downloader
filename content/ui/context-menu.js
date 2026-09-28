PDFAD.ContextMenuIntegration = class ContextMenuIntegration {
  constructor({ Zotero, command, eligibility, rootURI }) {
    this.Zotero = Zotero;
    this.command = command;
    this.eligibility = eligibility;
    this.rootURI = rootURI;
    this.menuID = "pdf-attachment-downloader-item-menu";
    this.mounted = false;
  }

  mount() {
    if (this.mounted) return;
    const icon = this.rootURI + "skin/download-pdf.svg";
    this.Zotero.MenuManager.registerMenu({
      menuID: this.menuID,
      pluginID: "pdf-attachment-downloader@vic-c33.github.io",
      target: "main/library/item",
      menus: [{
        menuType: "menuitem",
        l10nID: "pdf-attachment-downloader-command",
        icon,
        onShowing: (_event, context) => {
          const enabled = context.items.some((item) => this.eligibility.quickCheck(item));
          context.setVisible(enabled);
          context.setEnabled(enabled);
        },
        onCommand: (event) => this.command.runSelected(event.target.ownerGlobal),
      }],
    });
    this.mounted = true;
  }

  unmount() {
    if (!this.mounted) return;
    this.Zotero.MenuManager.unregisterMenu(this.menuID);
    this.mounted = false;
  }
};
