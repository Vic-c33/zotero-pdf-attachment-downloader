PDFAD.PluginLifecycle = class PluginLifecycle {
  constructor(context) {
    this.context = context;
    this.windows = new Map();
  }

  async addToWindow(win) {
    if (!win || this.windows.has(win)) return;
    this.windows.set(win, {});
  }

  async removeFromWindow(win) {
    if (!win || !this.windows.has(win)) return;
    this.windows.delete(win);
  }

  async shutdown() {
    for (const win of [...this.windows.keys()]) {
      await this.removeFromWindow(win);
    }
  }
};
