import test from "node:test";
import assert from "node:assert/strict";

import { loadScripts } from "../helpers/load-scripts.mjs";

const EXPECTED_CODES = {
  ATTACHED: "ATTACHED",
  EXISTING_PDF: "EXISTING_PDF",
  INELIGIBLE_ITEM: "INELIGIBLE_ITEM",
  READ_ONLY_LIBRARY: "READ_ONLY_LIBRARY",
  NO_PROVIDER: "NO_PROVIDER",
  MISSING_IDENTIFIER: "MISSING_IDENTIFIER",
  IDENTIFIER_RESOLUTION_FAILED: "IDENTIFIER_RESOLUTION_FAILED",
  SESSION_NOT_ESTABLISHED: "SESSION_NOT_ESTABLISHED",
  NETWORK_REQUIRED: "NETWORK_REQUIRED",
  HTTP_ERROR: "HTTP_ERROR",
  HTML_RESPONSE: "HTML_RESPONSE",
  INVALID_PDF: "INVALID_PDF",
  ATTACHMENT_IMPORT_FAILED: "ATTACHMENT_IMPORT_FAILED",
  CANCELLED: "CANCELLED",
  QUEUE_RUNNING: "QUEUE_RUNNING",
};

test("ResultCode exposes the exact frozen contract", () => {
  const { ResultCode } = loadScripts(["content/errors.js"]);

  assert.deepEqual({ ...ResultCode }, EXPECTED_CODES);
  assert.equal(Object.isFrozen(ResultCode), true);
});

test("PluginError retains stable context and removes unsafe details", () => {
  const { PluginError, ResultCode } = loadScripts(["content/errors.js"]);
  const cause = new Error("upstream failure");
  const error = new PluginError("download failed", {
    code: ResultCode.HTTP_ERROR,
    stage: "download",
    cause,
    details: {
      status: 502,
      host: "ieeexplore.ieee.org",
      itemID: 17,
      providerID: "ieee",
      headers: { cookie: "secret" },
      body: "sensitive response",
    },
  });

  assert.equal(Object.getPrototypeOf(PluginError.prototype).constructor.name, "Error");
  assert.equal(error.name, "PluginError");
  assert.equal(error.message, "download failed");
  assert.equal(error.code, ResultCode.HTTP_ERROR);
  assert.equal(error.stage, "download");
  assert.equal(error.cause, cause);
  assert.deepEqual(
    {
      status: error.details.status,
      host: error.details.host,
      itemID: error.details.itemID,
      providerID: error.details.providerID,
    },
    {
      status: 502,
      host: "ieeexplore.ieee.org",
      itemID: 17,
      providerID: "ieee",
    },
  );
  assert.equal("headers" in error.details, false);
  assert.equal("body" in error.details, false);
});

test("BatchSummary counts statuses and preserves result order", () => {
  const { BatchSummary } = loadScripts(["content/batch-summary.js"]);
  const results = [
    { itemID: 1, status: "success", code: "ATTACHED" },
    { itemID: 2, status: "skipped", code: "EXISTING_PDF" },
    { itemID: 3, status: "failed", code: "NO_PROVIDER" },
  ];

  const summary = BatchSummary.from(results);

  assert.deepEqual(
    {
      success: summary.success,
      skipped: summary.skipped,
      failed: summary.failed,
      total: summary.total,
    },
    { success: 1, skipped: 1, failed: 1, total: 3 },
  );
  assert.equal(summary.results.length, 3);
  assert.equal(summary.results[0], results[0]);
  assert.equal(summary.results[1], results[1]);
  assert.equal(summary.results[2], results[2]);
  assert.notEqual(summary.results, results);
});
