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
