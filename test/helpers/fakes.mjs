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
  return {
    providerID: "ieee",
    articleNumber,
    landingURL,
    pdfURL:
      `https://ieeexplore.ieee.org/stampPDF/getPDF.jsp?tp=&arnumber=${articleNumber}&ref=`,
    sourceURL: landingURL,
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
