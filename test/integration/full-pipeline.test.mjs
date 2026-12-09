import test from "node:test";
import assert from "node:assert/strict";

import {
  deferred,
  fakeAttachment,
  fakeImportedAttachment,
  fakePipelineEnvironment,
  fakeResponse,
  pipelineItem,
  validPDFBytes,
} from "../helpers/fakes.mjs";
import { loadScripts } from "../helpers/load-scripts.mjs";

const PRODUCTION_SCRIPTS = [
  "content/errors.js",
  "content/batch-summary.js",
  "content/providers/registry.js",
  "content/item-eligibility.js",
  "content/providers/arxiv.js",
  "content/providers/ieee.js",
  "content/temp-file-manager.js",
  "content/sessioned-fetcher.js",
  "content/pdf-validator.js",
  "content/attachment-importer.js",
  "content/progress-reporter.js",
  "content/queue.js",
  "content/command.js",
  "content/ui/toolbar.js",
  "content/ui/context-menu.js",
  "content/ui/shortcut.js",
  "content/tag-trigger.js",
  "content/lifecycle.js",
];

function pdfResponse(bytes = validPDFBytes(12000)) {
  const response = fakeResponse(200, bytes, { "Content-Type": "application/pdf" });
  response.responseURL = "https://ieeexplore.ieee.org/stampPDF/getPDF.jsp?tag=1";
  return response;
}

function crossrefResponse(doi, articleNumber) {
  return fakeResponse(200, {
    message: {
      DOI: doi,
      publisher: "IEEE",
      member: "263",
      resource: {
        primary: { URL: `https://ieeexplore.ieee.org/document/${articleNumber}/` },
      },
    },
  });
}

async function createLifecycle(environment) {
  const PDFAD = loadScripts(PRODUCTION_SCRIPTS);
  const lifecycle = new PDFAD.PluginLifecycle({
    id: "pdf-attachment-downloader@vic-c33.github.io",
    version: "0.1.0",
    rootURI: "resource://pdfad/",
    Zotero: environment.Zotero,
    IOUtils: environment.io,
    PathUtils: environment.pathUtils,
  });
  await lifecycle.startup();
  await lifecycle.addToWindow(environment.win);
  return { PDFAD, lifecycle };
}

test("direct IEEE URL completes download, disk validation, and one child import", async () => {
  const selected = pipelineItem({
    id: 1,
    url: "https://ieeexplore.ieee.org/document/10849561/",
  });
  const environment = fakePipelineEnvironment({
    items: [selected],
    httpHandler: () => pdfResponse(),
  });
  const { PDFAD, lifecycle } = await createLifecycle(environment);

  const result = await lifecycle.command.runSelected(environment.win);

  assert.equal(result.results[0].code, PDFAD.ResultCode.ATTACHED);
  assert.equal(environment.httpCalls.length, 1);
  assert.equal(environment.importCalls.length, 1);
  assert.equal(environment.importCalls[0].parentItemID, 1);
  assert.equal(environment.importCalls[0].contentType, "application/pdf");
  assert.equal(environment.importCalls[0].moveFile, true);
  assert.equal(
    environment.io.calls.some((call) => call.operation === "write" && call.bytes === 12000),
    true,
  );
  await lifecycle.shutdown();
});

test("explicit arXiv evidence takes priority over an IEEE DOI and imports the requested version", async () => {
  const selected = pipelineItem({
    id: 10,
    url: "https://arxiv.org/abs/2203.08232v2",
    DOI: "10.1109/ACCESS.2025.3532853",
  });
  const environment = fakePipelineEnvironment({
    items: [selected],
    httpHandler: () => {
      const response = pdfResponse();
      response.responseURL = "https://arxiv.org/pdf/2203.08232v2";
      return response;
    },
  });
  const { PDFAD, lifecycle } = await createLifecycle(environment);

  const result = await lifecycle.command.runSelected(environment.win);

  assert.equal(result.results[0].code, PDFAD.ResultCode.ATTACHED);
  assert.equal(environment.httpCalls.length, 1);
  assert.equal(environment.httpCalls[0].url, "https://arxiv.org/pdf/2203.08232v2");
  assert.equal(environment.importCalls.length, 1);
  assert.equal(environment.importCalls[0].title, "arXiv Preprint PDF");
  await lifecycle.shutdown();
});

test("invalid arXiv-looking evidence does not take priority over a valid IEEE DOI", async () => {
  const DOI = "10.1109/ACCESS.2025.3532853";
  const selected = pipelineItem({
    id: 11,
    DOI,
    extra: "arXiv:2501.00000",
  });
  const environment = fakePipelineEnvironment({
    items: [selected],
    httpHandler: ({ url }) => {
      if (url.startsWith("https://doi.org/")) {
        return fakeResponse(302, "", {
          Location: "https://ieeexplore.ieee.org/document/10849561/",
        });
      }
      return pdfResponse();
    },
  });
  const { PDFAD, lifecycle } = await createLifecycle(environment);

  const result = await lifecycle.command.runSelected(environment.win);

  assert.equal(result.results[0].code, PDFAD.ResultCode.ATTACHED);
  assert.deepEqual(environment.httpCalls.map((call) => call.url), [
    `https://doi.org/${DOI}`,
    "https://ieeexplore.ieee.org/stampPDF/getPDF.jsp?tp=&arnumber=10849561&ref=",
  ]);
  await lifecycle.shutdown();
});

test("mixed arXiv and IEEE selections remain serial and preserve result order", async () => {
  const arxiv = pipelineItem({ id: 20, url: "https://arxiv.org/abs/2501.01234" });
  const ieee = pipelineItem({
    id: 21,
    url: "https://ieeexplore.ieee.org/document/10849561/",
  });
  const environment = fakePipelineEnvironment({
    items: [arxiv, ieee],
    httpHandler: () => pdfResponse(),
  });
  const { PDFAD, lifecycle } = await createLifecycle(environment);

  const result = await lifecycle.command.runSelected(environment.win);

  assert.deepEqual([...result.results].map((entry) => entry.itemID), [20, 21]);
  assert.deepEqual([...result.results].map((entry) => entry.code), [
    PDFAD.ResultCode.ATTACHED,
    PDFAD.ResultCode.ATTACHED,
  ]);
  assert.deepEqual(environment.httpCalls.map((call) => call.url), [
    "https://arxiv.org/pdf/2501.01234",
    "https://ieeexplore.ieee.org/stampPDF/getPDF.jsp?tp=&arnumber=10849561&ref=",
  ]);
  assert.deepEqual(environment.importCalls.map((call) => call.parentItemID), [20, 21]);
  await lifecycle.shutdown();
});

test("conflicting arXiv evidence fails without requesting or importing a file", async () => {
  const selected = pipelineItem({
    id: 22,
    url: "https://arxiv.org/abs/2203.08232",
    extra: "arXiv:2501.01234",
  });
  const environment = fakePipelineEnvironment({
    items: [selected],
    httpHandler: () => {
      throw new Error("HTTP must not run");
    },
  });
  const { PDFAD, lifecycle } = await createLifecycle(environment);

  const result = await lifecycle.command.runSelected(environment.win);

  assert.equal(result.results[0].code, PDFAD.ResultCode.IDENTIFIER_RESOLUTION_FAILED);
  assert.equal(
    result.results[0].messageID,
    "pdf-attachment-downloader-identifier-resolution-failed",
  );
  assert.equal(environment.httpCalls.length, 0);
  assert.equal(environment.importCalls.length, 0);
  await lifecycle.shutdown();
});

test("DOI redirect failure falls back to exact Crossref and imports once", async () => {
  const DOI = "10.1109/ACCESS.2025.3532853";
  const selected = pipelineItem({ id: 2, DOI });
  const environment = fakePipelineEnvironment({
    items: [selected],
    httpHandler: ({ url }) => {
      if (url.startsWith("https://doi.org/")) return fakeResponse(500);
      if (url.startsWith("https://api.crossref.org/")) {
        return crossrefResponse(DOI.toLowerCase(), "10849561");
      }
      return pdfResponse();
    },
  });
  const { PDFAD, lifecycle } = await createLifecycle(environment);

  const result = await lifecycle.command.runSelected(environment.win);

  assert.equal(result.results[0].code, PDFAD.ResultCode.ATTACHED);
  assert.equal(environment.httpCalls.length, 3);
  assert.equal(environment.importCalls.length, 1);
  await lifecycle.shutdown();
});

test("existing PDF and missing identifier perform no download or import", async () => {
  const existing = pipelineItem({ id: 1, attachmentIDs: [20], url: "https://ieeexplore.ieee.org/document/10849561/" });
  const attachment = fakeAttachment({ id: 20, pdf: true, exists: true });
  const missing = pipelineItem({ id: 2 });
  const environment = fakePipelineEnvironment({
    items: [existing, attachment, missing],
    httpHandler: () => { throw new Error("HTTP must not run"); },
  });
  environment.win.selectedItems = [existing, missing];
  const { PDFAD, lifecycle } = await createLifecycle(environment);

  const result = await lifecycle.command.runSelected(environment.win);

  assert.deepEqual([...result.results].map((entry) => entry.code), [
    PDFAD.ResultCode.EXISTING_PDF,
    PDFAD.ResultCode.NO_PROVIDER,
  ]);
  assert.equal(environment.httpCalls.length, 0);
  assert.equal(environment.importCalls.length, 0);
  await lifecycle.shutdown();
});

test("502 HTML and 200 login HTML fail without attachments", async () => {
  const first = pipelineItem({ id: 1, url: "https://ieeexplore.ieee.org/document/10849561/" });
  const second = pipelineItem({ id: 2, url: "https://ieeexplore.ieee.org/document/10745592/" });
  const environment = fakePipelineEnvironment({
    items: [first, second],
    httpHandler: ({ url }) => {
      if (url.includes("10849561")) {
        const response = fakeResponse(
          502,
          new TextEncoder().encode("<script>temporary</script>"),
          { "Content-Type": "text/html" },
        );
        response.responseURL = `${url}&tag=1&tag=1`;
        return response;
      }
      const response = fakeResponse(
        200,
        new TextEncoder().encode("<html>Please login</html>"),
        { "Content-Type": "text/html" },
      );
      response.responseURL = url;
      return response;
    },
  });
  const { PDFAD, lifecycle } = await createLifecycle(environment);

  const result = await lifecycle.command.runSelected(environment.win);

  assert.deepEqual([...result.results].map((entry) => entry.code), [
    PDFAD.ResultCode.SESSION_NOT_ESTABLISHED,
    PDFAD.ResultCode.NETWORK_REQUIRED,
  ]);
  assert.equal(environment.importCalls.length, 0);
  await lifecycle.shutdown();
});

test("HTTP timeout fails without creating an attachment", async () => {
  const selected = pipelineItem({
    id: 1,
    url: "https://ieeexplore.ieee.org/document/10849561/",
  });
  const environment = fakePipelineEnvironment({
    items: [selected],
    httpHandler: () => {
      const error = new Error("Request timed out");
      error.name = "TimeoutError";
      throw error;
    },
  });
  const { PDFAD, lifecycle } = await createLifecycle(environment);

  const result = await lifecycle.command.runSelected(environment.win);

  assert.equal(result.results[0].code, PDFAD.ResultCode.HTTP_ERROR);
  assert.equal(environment.importCalls.length, 0);
  await lifecycle.shutdown();
});

test("import failure cleans its temporary path and later selected items continue in order", async () => {
  const items = [
    pipelineItem({ id: 1, url: "https://ieeexplore.ieee.org/document/10849561/" }),
    pipelineItem({ id: 2, url: "https://ieeexplore.ieee.org/document/10745592/" }),
    pipelineItem({ id: 3, url: "https://ieeexplore.ieee.org/document/11666578/" }),
  ];
  const environment = fakePipelineEnvironment({
    items,
    httpHandler: () => pdfResponse(),
    importHandler: async (options) => {
      if (options.parentItemID === 2) throw new Error("import failed");
      return fakeImportedAttachment({ id: 1000 + options.parentItemID });
    },
  });
  const { PDFAD, lifecycle } = await createLifecycle(environment);

  const result = await lifecycle.command.runSelected(environment.win);

  assert.deepEqual([...result.results].map((entry) => entry.itemID), [1, 2, 3]);
  assert.deepEqual([...result.results].map((entry) => entry.code), [
    PDFAD.ResultCode.ATTACHED,
    PDFAD.ResultCode.ATTACHMENT_IMPORT_FAILED,
    PDFAD.ResultCode.ATTACHED,
  ]);
  assert.deepEqual(environment.importCalls.map((call) => call.parentItemID), [1, 2, 3]);
  assert.equal(
    environment.io.calls.filter((call) => call.operation === "remove" && call.path.endsWith(".pdf")).length,
    3,
  );
  await lifecycle.shutdown();
});

test("a second command trigger returns QUEUE_RUNNING", async () => {
  const started = deferred();
  const response = deferred();
  const selected = pipelineItem({ id: 1, url: "https://ieeexplore.ieee.org/document/10849561/" });
  const environment = fakePipelineEnvironment({
    items: [selected],
    httpHandler: () => {
      started.resolve();
      return response.promise;
    },
  });
  const { PDFAD, lifecycle } = await createLifecycle(environment);
  const first = lifecycle.command.runSelected(environment.win);
  await started.promise;

  const second = await lifecycle.command.runSelected(environment.win);
  assert.equal(second.code, PDFAD.ResultCode.QUEUE_RUNNING);
  response.resolve(pdfResponse());
  await first;
  await lifecycle.shutdown();
});

test("a PDF added while downloading prevents a duplicate import", async () => {
  const started = deferred();
  const response = deferred();
  let attachmentIDs = [];
  const selected = pipelineItem({
    id: 1,
    url: "https://ieeexplore.ieee.org/document/10849561/",
  });
  selected.getAttachments = () => [...attachmentIDs];
  const existingPDF = fakeAttachment({ id: 20, pdf: true, exists: true });
  const environment = fakePipelineEnvironment({
    items: [selected],
    httpHandler: () => {
      started.resolve();
      return response.promise;
    },
  });
  const { PDFAD, lifecycle } = await createLifecycle(environment);
  const running = lifecycle.command.runSelected(environment.win);
  await started.promise;

  attachmentIDs = [20];
  environment.itemMap.set(20, existingPDF);
  response.resolve(pdfResponse());
  const result = await running;

  assert.equal(result.results[0].code, PDFAD.ResultCode.EXISTING_PDF);
  assert.equal(environment.importCalls.length, 0);
  await lifecycle.shutdown();
});
