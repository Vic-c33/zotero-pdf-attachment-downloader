import test from "node:test";
import assert from "node:assert/strict";

import {
  fakeImportedAttachment,
  fakeZoteroAttachments,
  ieeeCandidate,
} from "../helpers/fakes.mjs";
import { loadScripts } from "../helpers/load-scripts.mjs";

function createImporter(zotero) {
  const PDFAD = loadScripts(["content/errors.js", "content/attachment-importer.js"]);
  return { importer: new PDFAD.AttachmentImporter({ Zotero: zotero }), ...PDFAD };
}

function validatedDownload(overrides = {}) {
  return {
    path: "C:/Temp/paper.pdf",
    status: 200,
    contentType: "application/pdf",
    responseBytes: 12000,
    fileBytes: 12000,
    responseMagic: "%PDF-1.7",
    fileMagic: "%PDF-1.7",
    ...overrides,
  };
}

test("imports one validated PDF under the original parent", async () => {
  const attachment = fakeImportedAttachment({ id: 99 });
  const zotero = fakeZoteroAttachments({ attachment });
  const { importer } = createImporter(zotero);
  const parentItem = { id: 10 };
  const candidate = {
    ...ieeeCandidate(),
    providerID: "example",
    attachmentTitle: "Example Full Text PDF",
  };

  const result = await importer.importValidated({
    parentItem,
    candidate,
    download: validatedDownload(),
  });

  assert.equal(zotero.baseNameCalls.length, 1);
  assert.equal(zotero.baseNameCalls[0].parentItem, parentItem);
  assert.equal(zotero.baseNameCalls[0].options.attachmentTitle, "Example Full Text PDF");
  assert.equal(zotero.importCalls.length, 1);
  assert.equal(zotero.importCalls[0].file, "C:/Temp/paper.pdf");
  assert.equal(zotero.importCalls[0].parentItemID, parentItem.id);
  assert.equal(zotero.importCalls[0].title, "Example Full Text PDF");
  assert.equal(zotero.importCalls[0].fileBaseName, "ieee-full-text");
  assert.equal(zotero.importCalls[0].contentType, "application/pdf");
  assert.equal(zotero.importCalls[0].moveFile, true);
  assert.equal(attachment.getField("url"), candidate.sourceURL);
  assert.equal(attachment.saveCalls, 1);
  assert.equal(attachment.eraseCalls, 0);
  assert.equal(zotero.databaseCalls, 0);
  assert.equal(result.id, 99);
});

test("invalid inputs are refused before Zotero import", async () => {
  const cases = [
    { parentItem: {}, candidate: ieeeCandidate(), download: validatedDownload() },
    { parentItem: { id: 10 }, candidate: {}, download: validatedDownload() },
    { parentItem: { id: 10 }, candidate: ieeeCandidate(), download: validatedDownload({ path: "" }) },
    {
      parentItem: { id: 10 },
      candidate: ieeeCandidate(),
      download: validatedDownload({ fileMagic: "NOTPDF" }),
    },
  ];

  for (const input of cases) {
    const zotero = fakeZoteroAttachments({ attachment: fakeImportedAttachment() });
    const { importer, ResultCode } = createImporter(zotero);
    await assert.rejects(importer.importValidated(input), (error) => {
      assert.equal(error.code, ResultCode.ATTACHMENT_IMPORT_FAILED);
      return true;
    });
    assert.equal(zotero.importCalls.length, 0);
    assert.equal(zotero.databaseCalls, 0);
  }
});

test("import failures are wrapped without direct database access", async () => {
  const importError = new Error("file not found");
  const zotero = fakeZoteroAttachments({ importError });
  const { importer, ResultCode } = createImporter(zotero);

  await assert.rejects(
    importer.importValidated({
      parentItem: { id: 10 },
      candidate: ieeeCandidate(),
      download: validatedDownload(),
    }),
    (error) => {
      assert.equal(error.code, ResultCode.ATTACHMENT_IMPORT_FAILED);
      assert.equal(error.cause, importError);
      return true;
    },
  );
  assert.equal(zotero.importCalls.length, 1);
  assert.equal(zotero.databaseCalls, 0);
});

test("source URL save failure erases the newly imported attachment", async () => {
  const saveError = new Error("save failed");
  const attachment = fakeImportedAttachment({ saveError });
  const zotero = fakeZoteroAttachments({ attachment });
  const { importer, ResultCode } = createImporter(zotero);

  await assert.rejects(
    importer.importValidated({
      parentItem: { id: 10 },
      candidate: ieeeCandidate(),
      download: validatedDownload(),
    }),
    (error) => {
      assert.equal(error.code, ResultCode.ATTACHMENT_IMPORT_FAILED);
      assert.equal(error.cause, saveError);
      return true;
    },
  );
  assert.equal(attachment.saveCalls, 1);
  assert.equal(attachment.eraseCalls, 1);
  assert.equal(zotero.databaseCalls, 0);
});
