import test from "node:test";
import assert from "node:assert/strict";

import { deferred, fakeReporter, ieeeCandidate } from "../helpers/fakes.mjs";
import { loadScripts } from "../helpers/load-scripts.mjs";

function loadQueue() {
  return loadScripts(["content/errors.js", "content/batch-summary.js", "content/queue.js"]);
}

function item(id) {
  return {
    id,
    getDisplayTitle: () => `Item ${id}`,
  };
}

function queueFixture(overrides = {}) {
  const PDFAD = loadQueue();
  const items = new Map([1, 2, 3].map((id) => [id, item(id)]));
  const reporter = fakeReporter();
  const tempFiles = {
    removed: [],
    disposeCalls: 0,
    async remove(path) {
      this.removed.push(path);
    },
    async dispose() {
      this.disposeCalls += 1;
    },
  };
  const fetcher = {
    downloads: [],
    cancelAllCalls: 0,
    disposeCalls: 0,
    async download(candidate) {
      this.downloads.push(candidate.articleNumber);
      return {
        path: `C:/Temp/${candidate.articleNumber}.pdf`,
        status: 200,
        responseBytes: 12000,
        fileBytes: 12000,
        responseMagic: "%PDF-1.7",
        fileMagic: "%PDF-1.7",
      };
    },
    cancelAll() {
      this.cancelAllCalls += 1;
    },
    async dispose() {
      this.disposeCalls += 1;
    },
  };
  const provider = {
    id: "ieee",
    async resolve(currentItem) {
      return ieeeCandidate(String(10849560 + currentItem.id));
    },
    describeFailure() {
      return "provider-specific-failure";
    },
  };
  const dependencies = {
    Zotero: { Items: { getAsync: async (id) => items.get(id) } },
    eligibility: { evaluate: async () => ({ status: "process", code: null }) },
    providers: { find: () => provider },
    fetcher,
    validator: { validate: () => true },
    importer: {
      async importValidated({ parentItem }) {
        return { id: 100 + parentItem.id };
      },
    },
    tempFiles,
    reporter,
    logger: () => {},
    ...overrides,
  };
  const queue = new PDFAD.DownloadQueue(dependencies);
  return { PDFAD, queue, dependencies, fetcher, tempFiles, reporter, provider };
}

test("items start strictly in order", async () => {
  const firstEligibility = deferred();
  const firstStarted = deferred();
  const started = [];
  const { queue } = queueFixture({
    eligibility: {
      async evaluate(currentItem) {
        started.push(currentItem.id);
        if (currentItem.id === 1) {
          firstStarted.resolve();
          await firstEligibility.promise;
        }
        return { status: "process", code: null };
      },
    },
  });

  const running = queue.run([1, 2]);
  await firstStarted.promise;
  assert.deepEqual(started, [1]);
  firstEligibility.resolve();
  const results = await running;

  assert.deepEqual(started, [1, 1, 2, 2]);
  assert.deepEqual([...results].map((result) => result.itemID), [1, 2]);
});

test("one item failure does not stop later items and result order is stable", async () => {
  const { queue, provider, PDFAD } = queueFixture();
  provider.resolve = async (currentItem) => {
    if (currentItem.id === 2) {
      throw new PDFAD.PluginError("resolve failed", {
        code: PDFAD.ResultCode.IDENTIFIER_RESOLUTION_FAILED,
        stage: "identifier",
      });
    }
    return ieeeCandidate(String(10849560 + currentItem.id));
  };

  const results = await queue.run([1, 2, 3]);
  const summary = PDFAD.BatchSummary.from(results);

  assert.deepEqual([...results].map((result) => result.itemID), [1, 2, 3]);
  assert.deepEqual([...results].map((result) => result.status), ["success", "failed", "success"]);
  assert.equal(results[1].messageID, "provider-specific-failure");
  assert.deepEqual(
    { success: summary.success, skipped: summary.skipped, failed: summary.failed },
    { success: 2, skipped: 0, failed: 1 },
  );
});

test("skip, no-provider, invalid-PDF, and import failures use stable results and cleanup", async () => {
  const { queue, dependencies, tempFiles, fetcher, PDFAD } = queueFixture();
  dependencies.eligibility.evaluate = async (currentItem) =>
    currentItem.id === 1
      ? { status: "skipped", code: PDFAD.ResultCode.EXISTING_PDF }
      : { status: "process", code: null };
  dependencies.providers.find = (currentItem) => (currentItem.id === 2 ? null : {
    id: "ieee",
    resolve: async () => ieeeCandidate(String(10849560 + currentItem.id)),
  });

  let validationCalls = 0;
  dependencies.validator.validate = () => {
    validationCalls += 1;
    if (validationCalls === 1) {
      throw new PDFAD.PluginError("invalid", {
        code: PDFAD.ResultCode.INVALID_PDF,
        stage: "validation",
      });
    }
    return true;
  };

  const firstResults = await queue.run([1, 2, 3]);
  assert.deepEqual([...firstResults].map((result) => result.code), [
    PDFAD.ResultCode.EXISTING_PDF,
    PDFAD.ResultCode.NO_PROVIDER,
    PDFAD.ResultCode.INVALID_PDF,
  ]);
  assert.deepEqual(tempFiles.removed, ["C:/Temp/10849563.pdf"]);
  assert.equal(fetcher.disposeCalls, 1);
  assert.equal(tempFiles.disposeCalls, 1);

  const second = queueFixture({
    importer: {
      async importValidated() {
        throw new PDFAD.PluginError("import failed", {
          code: PDFAD.ResultCode.ATTACHMENT_IMPORT_FAILED,
          stage: "attachment",
        });
      },
    },
  });
  const importResults = await second.queue.run([1]);
  assert.equal(importResults[0].code, PDFAD.ResultCode.ATTACHMENT_IMPORT_FAILED);
  assert.deepEqual(second.tempFiles.removed, ["C:/Temp/10849561.pdf"]);
  assert.equal(second.fetcher.disposeCalls, 1);
  assert.equal(second.tempFiles.disposeCalls, 1);
});

test("cancellation prevents the next item and disposes outer resources once", async () => {
  let queue;
  const fixture = queueFixture({
    importer: {
      async importValidated({ parentItem }) {
        if (parentItem.id === 1) queue.cancel();
        return { id: 100 + parentItem.id };
      },
    },
  });
  queue = fixture.queue;

  const results = await queue.run([1, 2]);

  assert.equal(results[0].code, fixture.PDFAD.ResultCode.ATTACHED);
  assert.equal(results[1].code, fixture.PDFAD.ResultCode.CANCELLED);
  assert.equal(fixture.fetcher.downloads.length, 1);
  assert.equal(fixture.fetcher.cancelAllCalls, 1);
  assert.equal(fixture.fetcher.disposeCalls, 1);
  assert.equal(fixture.tempFiles.disposeCalls, 1);
});

test("one temporary-file cleanup failure does not stop later items", async () => {
  const imported = [];
  const diagnostics = [];
  const fixture = queueFixture({
    importer: {
      async importValidated({ parentItem }) {
        imported.push(parentItem.id);
        return { id: 100 + parentItem.id };
      },
    },
    logger: (entry) => diagnostics.push(entry),
  });
  let removeCalls = 0;
  fixture.tempFiles.remove = async () => {
    removeCalls += 1;
    if (removeCalls === 1) throw new Error("file is locked");
  };

  const results = await fixture.queue.run([1, 2]);

  assert.deepEqual([...results].map((result) => result.code), [
    fixture.PDFAD.ResultCode.ATTACHED,
    fixture.PDFAD.ResultCode.ATTACHED,
  ]);
  assert.deepEqual(imported, [1, 2]);
  assert.equal(removeCalls, 2);
  assert.deepEqual(diagnostics.map((entry) => ({ ...entry })), [{
    stage: "cleanup",
    itemID: 1,
    providerID: "ieee",
    code: "TEMP_FILE_CLEANUP_FAILED",
  }]);
});

test("outer cleanup failures are reported without hiding completed results", async () => {
  const diagnostics = [];
  const fixture = queueFixture({
    logger: (entry) => diagnostics.push(entry),
  });
  fixture.fetcher.dispose = async function dispose() {
    this.disposeCalls += 1;
    throw new Error("cookie context cleanup failed");
  };
  fixture.tempFiles.dispose = async function dispose() {
    this.disposeCalls += 1;
    throw new Error("temporary directory cleanup failed");
  };

  const results = await fixture.queue.run([1]);

  assert.equal(results[0].code, fixture.PDFAD.ResultCode.ATTACHED);
  assert.equal(fixture.fetcher.disposeCalls, 1);
  assert.equal(fixture.tempFiles.disposeCalls, 1);
  assert.deepEqual(diagnostics.map((entry) => ({ ...entry })), [
    { stage: "cleanup", code: "SESSION_CLEANUP_FAILED" },
    { stage: "cleanup", code: "TEMP_DIRECTORY_CLEANUP_FAILED" },
  ]);
});
