import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

test("manifest targets only Zotero 10.0.x", () => {
  const manifest = JSON.parse(fs.readFileSync("manifest.json", "utf8"));
  assert.equal(manifest.applications.zotero.id, "pdf-attachment-downloader@vic-c33.github.io");
  assert.equal(
    manifest.applications.zotero.update_url,
    "https://raw.githubusercontent.com/Vic-c33/zotero-pdf-attachment-downloader/main/updates.json",
  );
  assert.equal(manifest.applications.zotero.strict_min_version, "10.0");
  assert.equal(manifest.applications.zotero.strict_max_version, "10.0.*");
});

test("bootstrap exposes all Zotero lifecycle hooks", () => {
  const source = fs.readFileSync("bootstrap.js", "utf8");
  for (const hook of [
    "startup",
    "shutdown",
    "install",
    "uninstall",
    "onMainWindowLoad",
    "onMainWindowUnload",
  ]) {
    assert.match(source, new RegExp(`function ${hook}\\b|async function ${hook}\\b`));
  }
});

test("VM loader shares the PDFAD namespace and injected dependencies", async () => {
  const { loadScripts } = await import("../helpers/load-scripts.mjs");
  const fixtureDir = fs.mkdtempSync(path.join(os.tmpdir(), "pdfad-loader-"));
  const first = path.join(fixtureDir, "first.js");
  const second = path.join(fixtureDir, "second.js");
  fs.writeFileSync(first, "PDFAD.answer = injectedValue;", "utf8");
  fs.writeFileSync(second, "PDFAD.doubled = PDFAD.answer * 2;", "utf8");

  try {
    const PDFAD = loadScripts([first, second], { injectedValue: 21 });
    assert.equal(PDFAD.answer, 21);
    assert.equal(PDFAD.doubled, 42);
  } finally {
    fs.rmSync(fixtureDir, { recursive: true, force: true });
  }
});

test("plugin loads lifecycle once and delegates global entry points", async () => {
  const { loadScripts } = await import("../helpers/load-scripts.mjs");
  const calls = [];
  let PDFAD;

  class FakeLifecycle {
    constructor(context) {
      calls.push(["construct", context]);
    }

    async startup() {
      calls.push(["startup"]);
    }

    async addToWindow(win) {
      calls.push(["add", win]);
    }

    async removeFromWindow(win) {
      calls.push(["remove", win]);
    }

    async shutdown() {
      calls.push(["shutdown"]);
    }
  }

  const context = {
    rootURI: "resource://pdfad/",
    Services: {
      scriptloader: {
        loadSubScript(url) {
          calls.push(["load", url]);
          PDFAD.PluginLifecycle = FakeLifecycle;
        },
      },
    },
  };
  const win = {};

  PDFAD = loadScripts(["content/plugin.js"]);
  await PDFAD.init(context);
  await PDFAD.init(context);
  await PDFAD.addToWindow(win);
  await PDFAD.removeFromWindow(win);
  await PDFAD.shutdown();
  await PDFAD.shutdown();

  assert.deepEqual(calls, [
    ["load", "resource://pdfad/content/errors.js"],
    ["load", "resource://pdfad/content/batch-summary.js"],
    ["load", "resource://pdfad/content/providers/registry.js"],
    ["load", "resource://pdfad/content/item-eligibility.js"],
    ["load", "resource://pdfad/content/providers/arxiv.js"],
    ["load", "resource://pdfad/content/providers/ieee.js"],
    ["load", "resource://pdfad/content/temp-file-manager.js"],
    ["load", "resource://pdfad/content/sessioned-fetcher.js"],
    ["load", "resource://pdfad/content/pdf-validator.js"],
    ["load", "resource://pdfad/content/attachment-importer.js"],
    ["load", "resource://pdfad/content/progress-reporter.js"],
    ["load", "resource://pdfad/content/queue.js"],
    ["load", "resource://pdfad/content/command.js"],
    ["load", "resource://pdfad/content/tag-trigger.js"],
    ["load", "resource://pdfad/content/ui/toolbar.js"],
    ["load", "resource://pdfad/content/ui/context-menu.js"],
    ["load", "resource://pdfad/content/ui/shortcut.js"],
    ["load", "resource://pdfad/content/lifecycle.js"],
    ["construct", context],
    ["startup"],
    ["add", win],
    ["remove", win],
    ["shutdown"],
  ]);
  assert.equal(PDFAD.lifecycle, null);
  assert.equal(PDFAD.context, null);
});
