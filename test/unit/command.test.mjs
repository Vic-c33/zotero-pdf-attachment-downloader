import test from "node:test";
import assert from "node:assert/strict";

import {
  deferredQueue,
  fakeReporter,
  fakeWindowWithItems,
} from "../helpers/fakes.mjs";
import { loadScripts } from "../helpers/load-scripts.mjs";

function loadCommand() {
  return loadScripts(["content/errors.js", "content/batch-summary.js", "content/command.js"]);
}

test("ProgressReporter shows a localized reason for failed items", async () => {
  const windows = [];
  class ItemProgress {
    constructor(icon, title) {
      this.icon = icon;
      this.title = title;
      this.progress = [];
      this.errors = 0;
      this.texts = [title];
    }
    setProgress(value) {
      this.progress.push(value);
    }
    setError() {
      this.errors += 1;
    }
    setText(value) {
      this.texts.push(value);
    }
  }
  class ProgressWindow {
    constructor(options) {
      this.options = options;
      this.ItemProgress = ItemProgress;
      this.items = [];
      this.showCalls = 0;
      this.headlines = [];
      this.closeTimers = [];
      windows.push(this);
    }
    show() {
      this.showCalls += 1;
    }
    changeHeadline(value) {
      this.headlines.push(value);
    }
    startCloseTimer(value) {
      this.closeTimers.push(value);
    }
  }
  const { ProgressReporter, BatchSummary, ResultCode, resultMessageID } = loadScripts([
    "content/errors.js",
    "content/batch-summary.js",
    "content/progress-reporter.js",
  ], { Zotero: { ProgressWindow } });
  const reporter = new ProgressReporter({
    Zotero: { ProgressWindow },
    formatHeadline: async (summary) => `${summary.success}/${summary.skipped}/${summary.failed}`,
    formatResult: async (result) => `Localized ${resultMessageID(result.code)}`,
  });
  const currentItem = { id: 1, getDisplayTitle: () => "Paper" };

  reporter.startItem(currentItem);
  await reporter.completeItem(currentItem, {
    status: "failed",
    code: ResultCode.NETWORK_REQUIRED,
  });
  await reporter.finish(BatchSummary.from([{ status: "failed" }]));

  assert.equal(windows[0].options.closeOnClick, true);
  assert.equal(windows[0].showCalls, 1);
  assert.equal(reporter.items.get(1).icon, "attachmentPDF");
  assert.equal(reporter.items.get(1).title, "Paper");
  assert.deepEqual(reporter.items.get(1).progress, [50]);
  assert.equal(reporter.items.get(1).errors, 1);
  assert.deepEqual(reporter.items.get(1).texts, [
    "Paper",
    "Paper: Localized pdf-attachment-downloader-network-required",
  ]);
  assert.deepEqual(windows[0].headlines, ["0/0/1"]);
  assert.deepEqual(windows[0].closeTimers, [8000]);
  reporter.formatHeadline = async () => { throw new Error("localization unavailable"); };
  await reporter.finish(BatchSummary.from([{ status: "failed" }]));
  assert.match(windows[0].headlines[1], /1 failed/);
  assert.deepEqual(windows[0].closeTimers, [8000, 8000]);
});

test("a second trigger never starts another queue", async () => {
  const { DownloadCommand, ResultCode } = loadCommand();
  const queue = deferredQueue();
  const command = new DownloadCommand({
    queueFactory: () => queue,
    reporterFactory: () => fakeReporter(),
  });
  const first = command.runSelected(fakeWindowWithItems([{ id: 1 }]));
  const second = await command.runSelected(fakeWindowWithItems([{ id: 2 }]));

  assert.equal(second.code, ResultCode.QUEUE_RUNNING);
  assert.equal(queue.runCalls.length, 1);
  assert.deepEqual(queue.runCalls[0], [1]);
  queue.resolve([]);
  await first;
});

test("selection IDs are frozen synchronously and empty selections create no queue", async () => {
  const { DownloadCommand } = loadCommand();
  const queue = deferredQueue();
  let factoryCalls = 0;
  const command = new DownloadCommand({
    queueFactory: () => {
      factoryCalls += 1;
      return queue;
    },
    reporterFactory: () => fakeReporter(),
  });
  const items = [{ id: 1 }, { id: 2 }];
  const running = command.runSelected(fakeWindowWithItems(items));
  items[0].id = 99;
  items.push({ id: 3 });

  assert.deepEqual(queue.runCalls[0], [1, 2]);
  queue.resolve([]);
  await running;

  const emptyResult = await command.runSelected(fakeWindowWithItems([]));
  assert.equal(factoryCalls, 1);
  assert.equal(emptyResult.summary.total, 0);
});

test("running state resets after success, failure, and cancellation", async () => {
  const { DownloadCommand } = loadCommand();
  const queues = [];
  const command = new DownloadCommand({
    queueFactory: () => {
      const queue = deferredQueue();
      queues.push(queue);
      return queue;
    },
    reporterFactory: () => fakeReporter(),
  });
  const win = fakeWindowWithItems([{ id: 1 }]);

  const success = command.runSelected(win);
  assert.equal(command.isRunning, true);
  queues[0].resolve([]);
  await success;
  assert.equal(command.isRunning, false);

  const failure = command.runSelected(win);
  queues[1].reject(new Error("queue failed"));
  await assert.rejects(failure, /queue failed/);
  assert.equal(command.isRunning, false);

  const cancelled = command.runSelected(win);
  const shutdown = command.shutdown();
  assert.equal(queues[2].cancelCalls, 1);
  queues[2].resolve([{ itemID: 1, status: "failed", code: "CANCELLED" }]);
  await Promise.all([cancelled, shutdown]);
  assert.equal(command.isRunning, false);
});
