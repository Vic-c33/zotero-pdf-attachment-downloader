import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate as nextTurn } from "node:timers/promises";

import {
  deferred, fakeAttachment, fakeImportedAttachment, fakePipelineEnvironment,
  fakeResponse, pipelineItem, validPDFBytes,
} from "../helpers/fakes.mjs";
import { loadScripts } from "../helpers/load-scripts.mjs";

const scripts = [
  "content/errors.js", "content/batch-summary.js", "content/providers/registry.js",
  "content/item-eligibility.js", "content/providers/arxiv.js", "content/providers/ieee.js",
  "content/temp-file-manager.js", "content/sessioned-fetcher.js", "content/pdf-validator.js",
  "content/attachment-importer.js", "content/progress-reporter.js", "content/queue.js",
  "content/command.js", "content/tag-trigger.js", "content/ui/toolbar.js",
  "content/ui/context-menu.js", "content/ui/shortcut.js", "content/lifecycle.js",
];
const requestTag = "#fetch-pdf";
const failedTag = "#fetch-pdf-failed";
const pdf = () => fakeResponse(200, validPDFBytes(), { "Content-Type": "application/pdf" });

function taggedItem(id, { tags = [requestTag, "keep"], attachmentIDs = [], ...fields } = {}) {
  const item = pipelineItem({
    id, url: "https://arxiv.org/abs/2401.00510", ...fields, attachmentIDs,
  });
  const stored = new Set(tags);
  let draft = new Set(tags);
  return Object.assign(item, {
    stored, attachmentIDs, writes: 0, failSave: false, dirty: false,
    getTagType: (tag) => draft.has(tag) ? 0 : undefined,
    hasChanged: () => item.dirty,
    async reload() { draft = new Set(stored); },
    addTag: (tag) => draft.add(tag),
    removeTag: (tag) => draft.delete(tag),
    async save() {
      item.writes++;
      if (item.failSave) {
        draft = new Set(stored);
        throw new Error("fake tag save failure");
      }
      stored.clear();
      for (const tag of draft) stored.add(tag);
    },
    dropRequest() {
      stored.delete(requestTag);
      draft.delete(requestTag);
    },
    requestAgain() {
      stored.add(requestTag);
      draft.add(requestTag);
    },
  });
}

async function fixture(items, { enabled = false, httpHandler = pdf, importHandler } = {}) {
  const env = fakePipelineEnvironment({ items, httpHandler, importHandler });
  const { Zotero } = env;
  const observers = new Map();
  const prefs = new Map();
  const logs = [];
  const panes = [];
  const reads = [];
  let nextID = 0;
  const getItem = Zotero.Items.getAsync;
  Zotero.Items.getAsync = async (value) => {
    reads.push(value);
    return getItem(value);
  };
  Zotero.Libraries.userLibraryID = 1;
  Zotero.Prefs = {
    get: () => enabled,
    registerObserver(name, callback) {
      prefs.set(name, callback);
      return name;
    },
    unregisterObserver: (name) => prefs.delete(name),
  };
  Zotero.PreferencePanes = { register: async (pane) => { panes.push(pane); } };
  Zotero.Notifier = {
    registerObserver(observer, types) {
      assert.deepEqual([...types], ["item-tag"]);
      observers.set(++nextID, observer);
      return nextID;
    },
    unregisterObserver: (id) => observers.delete(id),
  };
  Zotero.Promise = { delay: nextTurn };
  Zotero.DB = { executeTransaction: async (callback) => callback() };
  Zotero.debug = (message) => logs.push(message);
  const PDFAD = loadScripts(scripts);
  const lifecycle = new PDFAD.PluginLifecycle({
    id: "pdf-attachment-downloader@vic-c33.github.io",
    rootURI: "resource://pdfad/",
    Zotero, IOUtils: env.io, PathUtils: env.pathUtils,
  });
  await lifecycle.startup();
  function notify(id, tag = requestTag, type = 0, libraryID = 1, event = "add") {
    for (const observer of observers.values()) {
      assert.equal(observer.notify(event, "item-tag", [id], {
        [id]: { tag, type, libraryID },
      }), undefined);
    }
  }
  return {
    ...env, lifecycle, observers, prefs, panes, reads, logs, notify,
    toggle(value) {
      enabled = value;
      for (const callback of prefs.values()) callback();
    },
  };
}

async function until(predicate) {
  for (let tries = 0; tries < 100 && !predicate(); tries++) await nextTurn();
  assert.ok(predicate(), "expected pipeline checkpoint");
}

test("only opt-in personal ordinary request tags are scheduled after the observer returns", async () => {
  const first = taggedItem(1);
  const second = taggedItem(2);
  const env = await fixture([first, second]);
  assert.equal(env.observers.size, 0);
  assert.equal(env.panes.length, 1);
  env.toggle(true);
  await env.lifecycle.startup();
  await env.lifecycle.addToWindow(env.win);
  env.reads.length = 0;
  assert.equal(env.observers.size, 1);
  env.notify("1-4", "other");
  env.notify("1-4", failedTag);
  env.notify("1-4", requestTag, 1);
  env.notify("1-4", requestTag, 0, 2);
  env.notify("1-4", requestTag, 0, 1, "modify");
  env.notify("1oops-4");
  const observer = env.observers.values().next().value;
  assert.equal(observer.notify("add", "item-tag", ["1-4", "1-4", "2-4", "3-4"], {
    "1-4": { tag: requestTag, type: 0, libraryID: 1 },
    "2-4": { tag: requestTag, type: 0, libraryID: 1 },
  }), undefined);
  assert.deepEqual(env.reads, []);
  await until(() => env.importCalls.length === 2 && second.writes === 1);
  assert.deepEqual(env.importCalls.map((call) => call.parentItemID), [1, 2]);
  assert.equal(env.progressWindows.length, 0);
  assert.deepEqual([...first.stored], ["keep"]);
  assert.deepEqual([...second.stored], ["keep"]);
  await env.lifecycle.shutdown();
  assert.equal(env.observers.size, 0);
  assert.equal(env.prefs.size, 0);
  await env.lifecycle.startup();
  assert.equal(env.observers.size, 1);
  await env.lifecycle.shutdown();
});

test("the manual snapshot has priority between tag jobs and the two sources share one download", async () => {
  const gate = deferred();
  const first = taggedItem(1);
  const second = taggedItem(2);
  const third = taggedItem(3, { tags: [] });
  const env = await fixture([first, second, third], {
    enabled: true,
    httpHandler: () => env.httpCalls.length === 1 ? gate.promise : pdf(),
    importHandler: ({ parentItemID }) => {
      const item = [first, second, third].find(({ id }) => id === parentItemID);
      item.attachmentIDs.push(100 + item.id);
      return fakeImportedAttachment({ id: 100 + item.id });
    },
  });
  const getItem = env.Zotero.Items.getAsync;
  env.Zotero.Items.getAsync = (value) => Array.isArray(value) && value.length
    ? Promise.resolve(value.map((id) => fakeAttachment({ id, pdf: true })))
    : getItem(value);
  env.notify("1-4");
  env.notify("2-4");
  await until(() => env.httpCalls.length === 1);
  env.win.selectedItems = [third, first];
  const manual = env.lifecycle.command.runSelected(env.win);
  env.win.selectedItems = [second];
  assert.equal((await env.lifecycle.command.runSelected(env.win)).code, "QUEUE_RUNNING");
  env.notify("1-4");
  assert.equal(env.progressWindows.length, 0);
  gate.resolve(pdf());
  const result = await manual;
  assert.equal(result.results[0].itemID, 3);
  assert.equal(result.results[1].code, "EXISTING_PDF");
  await until(() => second.writes === 1);
  assert.deepEqual(env.importCalls.map((call) => call.parentItemID), [1, 3, 2]);
  assert.equal(env.progressWindows.length, 1);
  await env.lifecycle.shutdown();
});

test("eligibility, failures, tag write errors, and pending retry markers remain distinct", async () => {
  const brokenWrite = taggedItem(1);
  brokenWrite.failSave = true;
  const unsupported = taggedItem(2, { url: "" });
  const existing = taggedItem(3, { tags: [requestTag, failedTag, "keep"], attachmentIDs: [31] });
  const missingFile = taggedItem(4, { attachmentIDs: [41] });
  const readOnly = taggedItem(5);
  const deleted = taggedItem(6);
  deleted.deleted = true;
  const env = await fixture([
    brokenWrite, unsupported, existing, missingFile, readOnly, deleted,
    fakeAttachment({ id: 31, pdf: true }), fakeAttachment({ id: 41, pdf: true, exists: false }),
  ], { enabled: true });
  readOnly.libraryID = 2;
  for (let id = 1; id <= 6; id++) env.notify(id + "-4");
  await until(() => missingFile.writes === 1);
  await env.lifecycle.command.runningPromise;
  assert.deepEqual(env.importCalls.map((call) => call.parentItemID), [1, 4]);
  assert.deepEqual([...brokenWrite.stored], [requestTag, "keep"]);
  assert.deepEqual([...unsupported.stored], ["keep", failedTag]);
  assert.deepEqual([...existing.stored], ["keep"]);
  assert.deepEqual([...readOnly.stored], [requestTag, "keep"]);
  assert.deepEqual([...deleted.stored], [requestTag, "keep"]);
  assert.ok(env.logs.some((entry) => entry.includes("TAG_SAVE_FAILED")));
  await env.lifecycle.shutdown();
});

test("removing a request during fetch prevents import while a later retry can run", async () => {
  const gate = deferred();
  const first = taggedItem(1);
  const removedWhileQueued = taggedItem(2);
  const env = await fixture([first, removedWhileQueued], {
    enabled: true, httpHandler: () => env.httpCalls.length === 1 ? gate.promise : pdf(),
  });
  env.notify("1-4");
  env.notify("2-4");
  await until(() => env.httpCalls.length === 1);
  first.dropRequest();
  removedWhileQueued.dropRequest();
  gate.resolve(pdf());
  await until(() => env.reads.includes(2));
  await env.lifecycle.command.runningPromise;
  assert.equal(env.importCalls.length, 0);
  assert.equal(env.httpCalls.length, 1);
  first.requestAgain();
  env.notify("1-4");
  await until(() => first.writes === 1);
  assert.equal(env.importCalls.length, 1);
  await env.lifecycle.shutdown();
});

test("a manual batch keeps running when pending tag requests are disabled", async () => {
  const gate = deferred();
  const manualItem = taggedItem(1, { tags: ["keep"] });
  const tagItem = taggedItem(2);
  const env = await fixture([manualItem, tagItem], { enabled: true, httpHandler: () => gate.promise });
  env.win.selectedItems = [manualItem];
  const manual = env.lifecycle.command.runSelected(env.win);
  await until(() => env.httpCalls.length === 1);
  env.notify("2-4");
  await nextTurn();
  assert.equal(env.httpCalls.length, 1);
  env.toggle(false);
  gate.resolve(pdf());
  assert.equal((await manual).results[0].code, "ATTACHED");
  assert.deepEqual([...tagItem.stored], [requestTag, "keep"]);
  assert.equal(env.progressWindows.length, 1);
  assert.deepEqual(env.importCalls.map(({ parentItemID }) => parentItemID), [1]);
  await env.lifecycle.shutdown();
});

test("removing and re-adding an active request coalesces into one attachment", async () => {
  const gate = deferred();
  const item = taggedItem(1, { tags: [requestTag, failedTag, "keep"] });
  const env = await fixture([item], { enabled: true, httpHandler: () => gate.promise });
  env.notify("1-4");
  await until(() => env.httpCalls.length === 1);
  item.dropRequest();
  item.requestAgain();
  env.notify("1-4");
  gate.resolve(pdf());
  await until(() => item.writes === 1);
  await env.lifecycle.shutdown();
  assert.equal(env.httpCalls.length, 1);
  assert.equal(env.importCalls.length, 1);
  assert.deepEqual([...item.stored], ["keep"]);
});

test("full shutdown cancels active tag work and drops a waiting manual batch", async () => {
  const item = taggedItem(1);
  let cancels = 0;
  const env = await fixture([item], {
    enabled: true,
    httpHandler: ({ options }) => new Promise((_resolve, reject) =>
      options.cancellerReceiver(() => {
        cancels++;
        reject(new Error("cancelled"));
      })),
  });
  env.notify("1-4");
  await until(() => env.httpCalls.length === 1);
  const manual = env.lifecycle.command.runSelected(env.win);
  await env.lifecycle.shutdown();
  assert.equal((await manual).code, "CANCELLED");
  assert.equal(cancels, 1);
  assert.equal(env.cookieContexts[0].disposeCalls, 1);
  assert.equal(env.progressWindows.length, 0);
  assert.equal(env.importCalls.length, 0);
  assert.deepEqual([...item.stored], [requestTag, "keep"]);
});

test("re-adding during cleanup after a cancellation is scheduled", async () => {
  const response = deferred();
  const cleanupStarted = deferred();
  const releaseCleanup = deferred();
  const item = taggedItem(1);
  const env = await fixture([item], {
    enabled: true, httpHandler: () => env.httpCalls.length === 1 ? response.promise : pdf(),
  });
  const newCookieContext = env.Zotero.HTTP.newCookieContext;
  env.Zotero.HTTP.newCookieContext = () => {
    const context = newCookieContext();
    if (env.cookieContexts.length === 1) {
      const dispose = context.dispose.bind(context);
      context.dispose = async () => {
        cleanupStarted.resolve();
        await releaseCleanup.promise;
        dispose();
      };
    }
    return context;
  };
  env.notify("1-4");
  await until(() => env.httpCalls.length === 1);
  item.dropRequest();
  response.resolve(pdf());
  await cleanupStarted.promise;
  item.requestAgain();
  env.notify("1-4");
  releaseCleanup.resolve();
  await until(() => item.writes === 1);
  assert.equal(env.httpCalls.length, 2);
  assert.equal(env.importCalls.length, 1);
  await env.lifecycle.shutdown();
});

test("a rolled back tag commit refreshes the shared item cache without re-downloading", async () => {
  const item = taggedItem(1, { tags: [requestTag, failedTag, "keep"] });
  const env = await fixture([item], { enabled: true });
  env.Zotero.DB.executeTransaction = async (callback) => {
    const before = [...item.stored];
    await callback();
    item.stored.clear();
    for (const tag of before) item.stored.add(tag);
    throw new Error("fake commit failure after save");
  };
  env.notify("1-4");
  await until(() => env.logs.some((entry) => entry.includes("TAG_SAVE_FAILED")));
  await env.lifecycle.command.runningPromise;
  assert.equal(item.getTagType(requestTag), 0);
  assert.equal(item.getTagType(failedTag), 0);
  assert.equal(env.httpCalls.length, 1);
  assert.equal(env.importCalls.length, 1);
  await env.lifecycle.shutdown();
});

test("disabling cancels only tag work, and immediate re-enabling waits for the old job", async () => {
  const first = taggedItem(1);
  const second = taggedItem(2);
  const third = taggedItem(3);
  const env = await fixture([first, second, third], {
    enabled: true,
    httpHandler: ({ options }) => env.httpCalls.length === 1
      ? new Promise((_resolve, reject) =>
        options.cancellerReceiver(() => reject(new Error("cancelled"))))
      : pdf(),
  });
  env.notify("1-4");
  env.notify("2-4");
  await until(() => env.httpCalls.length === 1);
  env.toggle(false);
  assert.equal(env.observers.size, 0);
  env.toggle(true);
  env.notify("3-4");
  await until(() => third.writes === 1);
  assert.deepEqual(env.importCalls.map(({ parentItemID }) => parentItemID), [3]);
  assert.equal(env.cookieContexts[0].disposeCalls, 1);
  assert.deepEqual([...first.stored], [requestTag, "keep"]);
  assert.deepEqual([...second.stored], [requestTag, "keep"]);
  await env.lifecycle.shutdown();
});
