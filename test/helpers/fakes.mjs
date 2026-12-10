export function fakeRegularItem({
  id = 1,
  libraryID = 1,
  attachmentIDs = [],
  deleted = false,
  topLevel = true,
} = {}) {
  return {
    id,
    libraryID,
    deleted,
    isRegularItem: () => true,
    isTopLevelItem: () => topLevel,
    getAttachments: () => [...attachmentIDs],
  };
}

export function fakeAttachment({
  id = 1,
  libraryID = 1,
  pdf = true,
  exists = true,
  deleted = false,
} = {}) {
  return {
    id,
    libraryID,
    deleted,
    isRegularItem: () => false,
    isTopLevelItem: () => false,
    isPDFAttachment: () => pdf,
    fileExists: async () => exists,
  };
}

export function fakeNote({ id = 1, libraryID = 1 } = {}) {
  return {
    id,
    libraryID,
    deleted: false,
    isRegularItem: () => false,
    isTopLevelItem: () => false,
    isNote: () => true,
  };
}

export function fakeAnnotation({ id = 1, libraryID = 1 } = {}) {
  return {
    id,
    libraryID,
    deleted: false,
    isRegularItem: () => false,
    isTopLevelItem: () => false,
    isAnnotation: () => true,
  };
}

export function fakeItem(fields = {}) {
  return {
    getField(name) {
      return fields[name] ?? fields[name.toLowerCase()] ?? "";
    },
  };
}

export function fakeResponse(status, body = "", headers = {}) {
  const normalizedHeaders = new Map(
    Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value]),
  );
  return {
    status,
    responseText: typeof body === "string" ? body : JSON.stringify(body),
    response: body,
    getResponseHeader(name) {
      return normalizedHeaders.get(name.toLowerCase()) ?? null;
    },
  };
}

export function fakeSession(responses = []) {
  const queue = [...responses];
  return {
    calls: [],
    async request(method, url, options = {}) {
      this.calls.push({ method, url, options });
      if (!queue.length) throw new Error("No fake response queued");
      const response = queue.shift();
      if (response instanceof Error) throw response;
      return response;
    },
  };
}

export function validPDFBytes(size = 12000) {
  const bytes = new Uint8Array(size);
  bytes.set(new TextEncoder().encode("%PDF-1.7\n"));
  return bytes;
}

export function fakeIO() {
  const files = new Map();
  const calls = [];
  return {
    files,
    calls,
    async makeDirectory(path, options) {
      calls.push({ operation: "makeDirectory", path, options });
    },
    async write(path, bytes) {
      const copy = new Uint8Array(bytes);
      files.set(path, copy);
      calls.push({ operation: "write", path, bytes: copy.length });
      return copy.length;
    },
    async read(path) {
      calls.push({ operation: "read", path });
      if (!files.has(path)) throw new Error(`Missing fake file: ${path}`);
      return new Uint8Array(files.get(path));
    },
    async stat(path) {
      calls.push({ operation: "stat", path });
      if (!files.has(path)) throw new Error(`Missing fake file: ${path}`);
      return { size: files.get(path).length };
    },
    async remove(path, options) {
      calls.push({ operation: "remove", path, options });
      files.delete(path);
    },
  };
}

export function fakePathUtils() {
  return {
    tempDir: "C:/Temp",
    join: (...parts) => parts.join("/").replace(/\/+/, "/"),
  };
}

export function fakeTempFiles() {
  let next = 0;
  return {
    created: [],
    removed: [],
    disposeCalls: 0,
    async createPDFPath() {
      const path = `C:/Temp/pdfad-${++next}.pdf`;
      this.created.push(path);
      return path;
    },
    async remove(path) {
      this.removed.push(path);
    },
    async dispose() {
      this.disposeCalls += 1;
    },
  };
}

export function fakeHTTP({
  body = validPDFBytes(),
  status = 200,
  contentType = "application/pdf",
  finalURL = "https://ieeexplore.ieee.org/stampPDF/getPDF.jsp?tag=1",
} = {}) {
  const calls = [];
  const cookieContext = {
    id: 77,
    disposeCalls: 0,
    dispose() {
      this.disposeCalls += 1;
    },
  };
  const http = {
    newCookieContextCalls: 0,
    newCookieContext() {
      this.newCookieContextCalls += 1;
      return cookieContext;
    },
    async request(method, url, options) {
      calls.push({ method, url, options });
      if (options.cancellerReceiver) options.cancellerReceiver(() => {});
      const bytes = body instanceof Uint8Array ? body : new TextEncoder().encode(String(body));
      return {
        status,
        response: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
        responseURL: finalURL,
        getResponseHeader(name) {
          return name.toLowerCase() === "content-type" ? contentType : null;
        },
      };
    },
  };
  return { http, calls, cookieContext };
}

export function ieeeCandidate(articleNumber = "10849561") {
  const landingURL = `https://ieeexplore.ieee.org/document/${articleNumber}`;
  const pdfURL =
    `https://ieeexplore.ieee.org/stampPDF/getPDF.jsp?tp=&arnumber=${articleNumber}&ref=`;
  return {
    providerID: "ieee",
    articleNumber,
    sourceURL: landingURL,
    attachmentTitle: "IEEE Full Text PDF",
    request: {
      method: "GET",
      url: pdfURL,
      headers: { Referer: landingURL },
      timeout: 60000,
      successCodes: [200],
      errorCodes: { 502: "SESSION_NOT_ESTABLISHED" },
    },
  };
}

export function fakeImportedAttachment({ id = 99, saveError = null } = {}) {
  const fields = new Map();
  return {
    id,
    saveCalls: 0,
    eraseCalls: 0,
    setField(name, value) {
      fields.set(name, value);
    },
    getField(name) {
      return fields.get(name) || "";
    },
    async saveTx() {
      this.saveCalls += 1;
      if (saveError) throw saveError;
    },
    async eraseTx() {
      this.eraseCalls += 1;
    },
  };
}

export function fakeZoteroAttachments({ attachment, importError = null } = {}) {
  const zotero = {
    importCalls: [],
    baseNameCalls: [],
    databaseCalls: 0,
    Attachments: {
      getFileBaseNameFromItem(parentItem, options) {
        zotero.baseNameCalls.push({ parentItem, options });
        return "ieee-full-text";
      },
      async importFromFile(options) {
        zotero.importCalls.push(options);
        if (importError) throw importError;
        return attachment;
      },
    },
    DB: {
      async queryAsync() {
        zotero.databaseCalls += 1;
        throw new Error("Direct database access is forbidden");
      },
    },
  };
  return zotero;
}

export function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

export function deferredQueue() {
  const completion = deferred();
  return {
    runCalls: [],
    cancelCalls: 0,
    run(itemIDs) {
      this.runCalls.push([...itemIDs]);
      return completion.promise;
    },
    cancel() {
      this.cancelCalls += 1;
    },
    resolve: completion.resolve,
    reject: completion.reject,
  };
}

export function fakeWindowWithItems(items) {
  return {
    ZoteroPane: {
      getSelectedItems: () => items,
    },
  };
}

export function fakeReporter() {
  return {
    started: [],
    completed: [],
    summaries: [],
    startItem(item) {
      this.started.push(item.id);
    },
    completeItem(item, result) {
      this.completed.push({ itemID: item.id, code: result.code });
    },
    finish(summary) {
      this.summaries.push(summary);
    },
  };
}

export function pipelineItem({
  id,
  url = "",
  DOI = "",
  extra = "",
  attachmentIDs = [],
  title = `Item ${id}`,
} = {}) {
  return {
    id,
    libraryID: 1,
    deleted: false,
    isRegularItem: () => true,
    isTopLevelItem: () => true,
    getAttachments: () => [...attachmentIDs],
    getDisplayTitle: () => title,
    getField(name) {
      if (name === "url") return url;
      if (name === "DOI") return DOI;
      if (name === "extra") return extra;
      return "";
    },
  };
}

export function fakePipelineEnvironment({ items = [], httpHandler, importHandler } = {}) {
  const itemMap = new Map(items.map((item) => [item.id, item]));
  const io = fakeIO();
  const pathUtils = fakePathUtils();
  const httpCalls = [];
  const cookieContexts = [];
  const importCalls = [];
  const registeredMenus = [];
  const unregisteredMenus = [];
  const progressWindows = [];

  class ProgressWindow {
    constructor(options) {
      this.options = options;
      this.items = [];
      this.headlines = [];
      this.closeTimers = [];
      this.closed = false;
      const items = this.items;
      this.ItemProgress = class {
        constructor(_icon, title) {
          this.title = title;
          this.errors = 0;
          items.push(this);
        }
        setProgress() {}
        setError() { this.errors++; }
        setText(text) { this.text = text; }
      };
      progressWindows.push(this);
    }
    show() {}
    changeHeadline(headline) { this.headlines.push(headline); }
    startCloseTimer(delay) { this.closeTimers.push(delay); }
    close() { this.closed = true; }
  }

  const Zotero = {
    Libraries: { get: () => ({ editable: true }) },
    Prefs: { get: () => false, registerObserver: () => null },
    PreferencePanes: { register: async () => null },
    Items: {
      async getAsync(value) {
        return Array.isArray(value)
          ? value.map((id) => itemMap.get(id))
          : itemMap.get(value);
      },
    },
    HTTP: {
      newCookieContext() {
        const context = {
          id: 100 + cookieContexts.length,
          disposeCalls: 0,
          dispose() {
            this.disposeCalls += 1;
          },
        };
        cookieContexts.push(context);
        return context;
      },
      async request(method, url, options) {
        const call = { method, url, options };
        httpCalls.push(call);
        return httpHandler(call);
      },
    },
    Attachments: {
      getFileBaseNameFromItem: (parentItem) => `item-${parentItem.id}`,
      async importFromFile(options) {
        importCalls.push(options);
        if (importHandler) return importHandler(options);
        return fakeImportedAttachment({ id: 1000 + options.parentItemID });
      },
    },
    ProgressWindow,
    MenuManager: {
      registerMenu: (config) => registeredMenus.push(config),
      unregisterMenu: (id) => unregisteredMenus.push(id),
    },
    debug: () => {},
  };

  const noteButton = new FakePipelineElement();
  const toolbar = new FakePipelineElement();
  const selectionListeners = new Set();
  const windowListeners = new Map();
  const localizationLinks = [];
  const win = {
    navigator: { platform: "Win32" },
    selectedItems: items.filter((item) => item.isRegularItem()),
    ZoteroPane: {
      getSelectedItems: () => win.selectedItems,
      itemsView: {
        onSelect: {
          addListener: (listener) => selectionListeners.add(listener),
          removeListener: (listener) => selectionListeners.delete(listener),
        },
      },
    },
    document: {
      l10n: {
        formatValue: async (_id, values) =>
          `${values.success}/${values.skipped}/${values.failed}`,
      },
      createXULElement: () => new FakePipelineElement(),
      getElementById(id) {
        if (id === "zotero-items-toolbar") return toolbar;
        if (id === "zotero-tb-note-add") return noteButton;
        return null;
      },
      querySelectorAll: () => localizationLinks,
    },
    MozXULElement: {
      insertFTLIfNeeded(href) {
        const link = new FakePipelineElement();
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
    Zotero,
    io,
    pathUtils,
    win,
    itemMap,
    httpCalls,
    cookieContexts,
    importCalls,
    registeredMenus,
    unregisteredMenus,
    progressWindows,
    selectionListeners,
    windowListeners,
    localizationLinks,
    noteButton,
  };
}

class FakePipelineElement {
  constructor() {
    this.attributes = new Map();
    this.listeners = new Map();
    this.style = {};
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
