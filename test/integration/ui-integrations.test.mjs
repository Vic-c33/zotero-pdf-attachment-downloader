import test from "node:test";
import assert from "node:assert/strict";

import { deferred, fakeRegularItem } from "../helpers/fakes.mjs";
import { loadScripts } from "../helpers/load-scripts.mjs";

class FakeElement {
  constructor(tagName = "toolbarbutton") {
    this.tagName = tagName.toUpperCase();
    this.attributes = new Map();
    this.listeners = new Map();
    this.style = {
      setProperty(name, value) {
        this[name] = value;
      },
    };
    this.disabled = true;
    this.removed = false;
  }
  setAttribute(name, value) {
    this.attributes.set(name, value);
    if (name === "id") this.id = value;
  }
  getAttribute(name) {
    return this.attributes.get(name) || "";
  }
  addEventListener(type, listener) {
    this.listeners.set(type, listener);
  }
  removeEventListener(type, listener) {
    if (this.listeners.get(type) === listener) this.listeners.delete(type);
  }
  after(element) {
    this.afterElement = element;
  }
  remove() {
    this.removed = true;
  }
}

function fakeWindow({ toolbar = true, note = true, items = [] } = {}) {
  const toolbarElement = toolbar ? new FakeElement("toolbar") : null;
  const noteElement = note ? new FakeElement("toolbarbutton") : null;
  const selectionListeners = new Set();
  const windowListeners = new Map();
  const localizationLinks = [];
  const document = {
    createXULElement: (tag) => new FakeElement(tag),
    getElementById(id) {
      if (id === "zotero-items-toolbar") return toolbarElement;
      if (id === "zotero-tb-note-add") return noteElement;
      return null;
    },
    querySelectorAll: () => localizationLinks,
  };
  const win = {
    document,
    navigator: { platform: "Win32" },
    ZoteroPane: {
      getSelectedItems: () => items,
      itemsView: {
        onSelect: {
          addListener: (listener) => selectionListeners.add(listener),
          removeListener: (listener) => selectionListeners.delete(listener),
        },
      },
    },
    MozXULElement: {
      insertFTLIfNeeded(href) {
        const link = new FakeElement("link");
        link.setAttribute("href", href);
        localizationLinks.push(link);
      },
    },
    addEventListener(type, listener, capture) {
      windowListeners.set(type, { listener, capture });
    },
    removeEventListener(type, listener, capture) {
      const current = windowListeners.get(type);
      if (current && current.listener === listener && current.capture === capture) {
        windowListeners.delete(type);
      }
    },
  };
  return {
    win,
    toolbarElement,
    noteElement,
    selectionListeners,
    windowListeners,
    localizationLinks,
  };
}

test("toolbar mounts once, refreshes selection state, delegates, and unmounts cleanly", async () => {
  const { ToolbarIntegration } = loadScripts(["content/ui/toolbar.js"]);
  const selected = fakeRegularItem({ id: 1 });
  const fixture = fakeWindow({ items: [selected] });
  const command = { calls: [], runSelected(win) { this.calls.push(win); } };
  const eligibility = { evaluate: async () => ({ status: "process", code: null }) };
  const toolbar = new ToolbarIntegration({
    win: fixture.win,
    command,
    eligibility,
    rootURI: "resource://pdfad/",
  });

  await toolbar.mount();
  await toolbar.mount();

  const button = fixture.noteElement.afterElement;
  assert.equal(button.id, "pdf-attachment-downloader-toolbar-button");
  assert.equal(
    button.getAttribute("data-l10n-id"),
    "pdf-attachment-downloader-toolbar-tooltip",
  );
  assert.equal(button.getAttribute("class"), "zotero-tb-button");
  assert.equal(
    button.style.listStyleImage,
    'url("resource://pdfad/skin/download-pdf.svg")',
  );
  assert.equal(button.style.fill, "currentColor");
  assert.equal(button.style["-moz-context-properties"], "fill, fill-opacity");
  assert.equal(button.disabled, false);
  assert.equal(fixture.selectionListeners.size, 1);
  button.listeners.get("command")();
  assert.deepEqual(command.calls, [fixture.win]);

  toolbar.unmount();
  toolbar.unmount();
  assert.equal(button.removed, true);
  assert.equal(fixture.selectionListeners.size, 0);
});

test("toolbar missing anchors logs a diagnostic and stale refreshes cannot re-enable", async () => {
  const { ToolbarIntegration } = loadScripts(["content/ui/toolbar.js"]);
  const diagnostics = [];
  const missing = fakeWindow({ toolbar: false, note: false });
  const missingToolbar = new ToolbarIntegration({
    win: missing.win,
    command: { runSelected() {} },
    eligibility: { evaluate: async () => ({ status: "process" }) },
    rootURI: "resource://pdfad/",
    logger: (entry) => diagnostics.push(entry),
  });
  assert.equal(await missingToolbar.mount(), false);
  assert.equal(diagnostics.length, 1);

  const first = deferred();
  const items = [fakeRegularItem({ id: 1 })];
  const fixture = fakeWindow({ items });
  let calls = 0;
  const toolbar = new ToolbarIntegration({
    win: fixture.win,
    command: { runSelected() {} },
    eligibility: {
      evaluate: async () => (++calls === 1 ? first.promise : { status: "failed" }),
    },
    rootURI: "resource://pdfad/",
  });
  const mounting = toolbar.mount();
  await Promise.resolve();
  const refresh = [...fixture.selectionListeners][0]();
  await refresh;
  first.resolve({ status: "process" });
  await mounting;
  assert.equal(fixture.noteElement.afterElement.disabled, true);
});

test("context menu uses quick eligibility and delegates to the shared command", () => {
  const registered = [];
  const unregistered = [];
  const Zotero = {
    MenuManager: {
      registerMenu: (config) => registered.push(config),
      unregisterMenu: (id) => unregistered.push(id),
    },
  };
  const command = { calls: [], runSelected(win) { this.calls.push(win); } };
  const eligibility = { quickCheck: (item) => item.allowed };
  const { ContextMenuIntegration } = loadScripts(["content/ui/context-menu.js"]);
  const menu = new ContextMenuIntegration({
    Zotero,
    command,
    eligibility,
    rootURI: "resource://pdfad/",
  });

  menu.mount();
  menu.mount();
  assert.equal(registered.length, 1);
  assert.equal(registered[0].pluginID, "pdf-attachment-downloader@vic-c33.github.io");
  assert.equal(registered[0].target, "main/library/item");
  const menuItem = registered[0].menus[0];
  assert.equal(menuItem.icon, "resource://pdfad/skin/download-pdf.svg");
  const state = { visible: null, enabled: null };
  menuItem.onShowing(null, {
    items: [{ allowed: false }, { allowed: true }],
    setVisible: (value) => { state.visible = value; },
    setEnabled: (value) => { state.enabled = value; },
  });
  assert.deepEqual(state, { visible: true, enabled: true });
  const ownerGlobal = {};
  menuItem.onCommand({ target: { ownerGlobal } });
  assert.deepEqual(command.calls, [ownerGlobal]);
  menu.unmount();
  menu.unmount();
  assert.deepEqual(unregistered, ["pdf-attachment-downloader-item-menu"]);
});

test("lifecycle survives missing toolbar and shuts down in cleanup order", async () => {
  const order = [];
  const registered = [];
  const Zotero = {
    Libraries: { get: () => ({ editable: true }) },
    Prefs: { get: () => false, registerObserver: () => null },
    PreferencePanes: { register: async () => null },
    Items: { getAsync: async () => [] },
    HTTP: {},
    Attachments: {},
    ProgressWindow: class {},
    debug: () => {},
    MenuManager: {
      registerMenu: (config) => registered.push(config),
      unregisterMenu: (id) => order.push(`menu:${id}`),
    },
  };
  const PDFAD = loadScripts([
    "content/errors.js",
    "content/batch-summary.js",
    "content/providers/registry.js",
    "content/item-eligibility.js",
    "content/providers/arxiv.js",
    "content/providers/ieee.js",
    "content/temp-file-manager.js",
    "content/sessioned-fetcher.js",
    "content/pdf-validator.js",
    "content/attachment-importer.js",
    "content/progress-reporter.js",
    "content/queue.js",
    "content/command.js",
    "content/ui/toolbar.js",
    "content/ui/context-menu.js",
    "content/ui/shortcut.js",
    "content/tag-trigger.js",
    "content/lifecycle.js",
  ]);
  const lifecycle = new PDFAD.PluginLifecycle({
    id: "pdf-attachment-downloader@vic-c33.github.io",
    rootURI: "resource://pdfad/",
    Zotero,
    IOUtils: {},
    PathUtils: {},
  });
  await lifecycle.startup();
  const fixture = fakeWindow({ toolbar: false, note: false });
  const otherLink = new FakeElement("link");
  otherLink.setAttribute("href", "other.ftl");
  fixture.localizationLinks.push(otherLink);
  await lifecycle.addToWindow(fixture.win);
  await lifecycle.addToWindow(fixture.win);

  assert.equal(registered.length, 1);
  assert.equal(fixture.windowListeners.has("keydown"), true);
  assert.equal(lifecycle.windows.size, 1);
  lifecycle.command.shutdown = async () => order.push("command");
  const integrations = lifecycle.windows.get(fixture.win);
  const originalToolbarUnmount = integrations.toolbar.unmount.bind(integrations.toolbar);
  integrations.toolbar.unmount = () => { order.push("toolbar"); originalToolbarUnmount(); };
  const originalShortcutUnmount = integrations.shortcut.unmount.bind(integrations.shortcut);
  integrations.shortcut.unmount = () => { order.push("shortcut"); originalShortcutUnmount(); };

  await lifecycle.shutdown();
  await lifecycle.shutdown();

  assert.deepEqual(order, [
    "command",
    "toolbar",
    "shortcut",
    "menu:pdf-attachment-downloader-item-menu",
  ]);
  assert.equal(fixture.windowListeners.has("keydown"), false);
  assert.equal(otherLink.removed, false);
  assert.equal(
    fixture.localizationLinks.find((link) => link.getAttribute("href") === "pdf-attachment-downloader.ftl").removed,
    true,
  );
});

test("lifecycle removes every UI resource when command shutdown fails", async () => {
  const unregistered = [];
  const Zotero = {
    Libraries: { get: () => ({ editable: true }) },
    Prefs: { get: () => false, registerObserver: () => null },
    PreferencePanes: { register: async () => null },
    Items: { getAsync: async () => [] },
    HTTP: {},
    Attachments: {},
    ProgressWindow: class {},
    debug: () => {},
    MenuManager: {
      registerMenu() {},
      unregisterMenu: (id) => unregistered.push(id),
    },
  };
  const PDFAD = loadScripts([
    "content/errors.js", "content/batch-summary.js", "content/providers/registry.js",
    "content/item-eligibility.js", "content/providers/arxiv.js", "content/providers/ieee.js",
    "content/temp-file-manager.js",
    "content/sessioned-fetcher.js", "content/pdf-validator.js", "content/attachment-importer.js",
    "content/progress-reporter.js", "content/queue.js", "content/command.js",
    "content/ui/toolbar.js", "content/ui/context-menu.js", "content/ui/shortcut.js",
    "content/tag-trigger.js",
    "content/lifecycle.js",
  ]);
  const lifecycle = new PDFAD.PluginLifecycle({
    id: "pdf-attachment-downloader@vic-c33.github.io",
    rootURI: "resource://pdfad/",
    Zotero,
    IOUtils: {},
    PathUtils: {},
  });
  await lifecycle.startup();
  const fixture = fakeWindow();
  await lifecycle.addToWindow(fixture.win);
  lifecycle.command.shutdown = async () => { throw new Error("cleanup failed"); };

  await assert.rejects(lifecycle.shutdown(), /cleanup failed/);

  assert.equal(fixture.selectionListeners.size, 0);
  assert.equal(fixture.windowListeners.size, 0);
  assert.equal(fixture.noteElement.afterElement.removed, true);
  assert.deepEqual(unregistered, ["pdf-attachment-downloader-item-menu"]);
  assert.equal(lifecycle.windows.size, 0);
  assert.equal(lifecycle.started, false);
});
