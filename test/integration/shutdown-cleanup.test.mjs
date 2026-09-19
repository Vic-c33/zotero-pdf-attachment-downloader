import test from "node:test";
import assert from "node:assert/strict";

import {
  deferred,
  fakePipelineEnvironment,
  pipelineItem,
} from "../helpers/fakes.mjs";
import { loadScripts } from "../helpers/load-scripts.mjs";

const SCRIPTS = [
  "content/errors.js", "content/batch-summary.js", "content/providers/registry.js",
  "content/item-eligibility.js", "content/providers/ieee.js", "content/temp-file-manager.js",
  "content/sessioned-fetcher.js", "content/pdf-validator.js", "content/attachment-importer.js",
  "content/progress-reporter.js", "content/queue.js", "content/command.js",
  "content/ui/toolbar.js", "content/ui/context-menu.js", "content/ui/shortcut.js",
  "content/lifecycle.js",
];

test("shutdown cancels requests and removes every runtime resource", async () => {
  const requestStarted = deferred();
  let cancelCalls = 0;
  const selected = pipelineItem({ id: 1, url: "https://ieeexplore.ieee.org/document/10849561/" });
  const environment = fakePipelineEnvironment({
    items: [selected],
    httpHandler: ({ options }) => new Promise((_resolve, reject) => {
      options.cancellerReceiver(() => {
        cancelCalls += 1;
        reject(new Error("cancelled"));
      });
      requestStarted.resolve();
    }),
  });
  const PDFAD = loadScripts(SCRIPTS);
  const lifecycle = new PDFAD.PluginLifecycle({
    id: "pdf-attachment-downloader@local",
    rootURI: "resource://pdfad/",
    Zotero: environment.Zotero,
    IOUtils: environment.io,
    PathUtils: environment.pathUtils,
  });
  await lifecycle.startup();
  await lifecycle.addToWindow(environment.win);
  const running = lifecycle.command.runSelected(environment.win);
  await requestStarted.promise;

  await lifecycle.shutdown();
  const result = await running;

  assert.equal(result.results[0].code, PDFAD.ResultCode.CANCELLED);
  assert.equal(cancelCalls, 1);
  assert.equal(environment.cookieContexts[0].disposeCalls, 1);
  assert.equal(
    environment.io.calls.some(
      (call) => call.operation === "remove" && call.options.recursive === true,
    ),
    true,
  );
  assert.equal(environment.selectionListeners.size, 0);
  assert.equal(environment.windowListeners.size, 0);
  assert.deepEqual(environment.unregisteredMenus, ["pdf-attachment-downloader-item-menu"]);
  assert.equal(environment.noteButton.afterElement.removed, true);
  assert.equal(
    environment.localizationLinks.find(
      (link) => link.getAttribute("href") === "pdf-attachment-downloader.ftl",
    ).removed,
    true,
  );
});
