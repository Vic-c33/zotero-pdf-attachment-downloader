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
