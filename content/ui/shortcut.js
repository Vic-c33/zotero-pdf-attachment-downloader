(() => {
  const editableTags = new Set([
    "INPUT",
    "TEXTAREA",
    "TEXTBOX",
    "SEARCH-TEXTBOX",
    "QUICK-SEARCH-TEXTBOX",
    "MENULIST",
  ]);

  function isEditableTarget(target) {
    if (!target) return false;
    if (editableTags.has(String(target.tagName || "").toUpperCase())) return true;
    if (target.isContentEditable) return true;
    return Boolean(
      typeof target.closest === "function" &&
        target.closest(
          "input, textarea, textbox, search-textbox, quick-search-textbox, menulist, [contenteditable='true']",
        ),
    );
  }

  PDFAD.ShortcutIntegration = class ShortcutIntegration {
    constructor({ win, command }) {
      this.win = win;
      this.command = command;
      this.mounted = false;
      this.onKeyDown = (event) => this.handleKeyDown(event);
    }

    mount() {
      if (this.mounted) return;
      this.win.addEventListener("keydown", this.onKeyDown, true);
      this.mounted = true;
    }

    unmount() {
      if (!this.mounted) return;
      this.win.removeEventListener("keydown", this.onKeyDown, true);
      this.mounted = false;
    }

    handleKeyDown(event) {
      if (
        event.repeat ||
        event.isComposing ||
        String(event.key).toLowerCase() !== "d" ||
        isEditableTarget(event.target)
      ) return;

      const isMac = /Mac/i.test(this.win.navigator.platform || "");
      const modifiersMatch = isMac
        ? event.metaKey && event.altKey && !event.ctrlKey && !event.shiftKey
        : event.ctrlKey && event.altKey && !event.metaKey && !event.shiftKey;
      if (!modifiersMatch) return;

      event.preventDefault();
      this.command.runSelected(this.win);
    }
  };
})();
