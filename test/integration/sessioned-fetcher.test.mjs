import test from "node:test";
import assert from "node:assert/strict";

import {
  fakeHTTP,
  fakeIO,
  fakePathUtils,
  fakeTempFiles,
  ieeeCandidate,
  validPDFBytes,
} from "../helpers/fakes.mjs";
import { loadScripts } from "../helpers/load-scripts.mjs";

function loadFetcher() {
  return loadScripts([
    "content/errors.js",
    "content/temp-file-manager.js",
    "content/sessioned-fetcher.js",
  ]);
}

test("download uses the provider candidate request in one isolated context", async () => {
  const { SessionedFetcher } = loadFetcher();
  const { http, calls, cookieContext } = fakeHTTP({ body: validPDFBytes(12000) });
  const fetcher = new SessionedFetcher({
    http,
    io: fakeIO(),
    tempFiles: fakeTempFiles(),
  });
  const value = ieeeCandidate("10849561");

  const result = await fetcher.download(value);

  assert.equal(http.newCookieContextCalls, 1);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.userContextId, cookieContext.id);
  assert.equal(calls[0].options.responseType, "arraybuffer");
  assert.equal(calls[0].method, value.request.method);
  assert.equal(calls[0].url, value.request.url);
  assert.equal(calls[0].options.timeout, value.request.timeout);
  assert.equal(calls[0].options.errorDelayMax, 0);
  assert.deepEqual([...calls[0].options.successCodes], [200]);
  assert.equal(calls[0].options.anon, undefined);
  assert.equal(calls[0].options.headers.Referer, value.request.headers.Referer);
  assert.equal(result.responseBytes, 12000);
  assert.equal(result.fileBytes, 12000);
  assert.match(result.responseMagic, /^%PDF-/);
  assert.match(result.fileMagic, /^%PDF-/);
  assert.equal(result.sourceURL, value.sourceURL);
});

test("generic requests retain provider options but enforce session settings", async () => {
  const { SessionedFetcher } = loadFetcher();
  const { http, calls, cookieContext } = fakeHTTP();
  const fetcher = new SessionedFetcher({ http, io: fakeIO(), tempFiles: fakeTempFiles() });

  await fetcher.request("GET", "https://doi.org/example", {
    followRedirects: false,
    responseType: "text",
    timeout: 5000,
    errorDelayMax: 999,
    userContextId: 999,
  });

  assert.equal(calls[0].options.followRedirects, false);
  assert.equal(calls[0].options.responseType, "text");
  assert.equal(calls[0].options.timeout, 5000);
  assert.equal(calls[0].options.errorDelayMax, 0);
  assert.equal(calls[0].options.userContextId, cookieContext.id);
});

test("cancelAll cancels every active request and dispose releases the context once", async () => {
  const { SessionedFetcher } = loadFetcher();
  const cookieContext = {
    id: 88,
    disposeCalls: 0,
    dispose() {
      this.disposeCalls += 1;
    },
  };
  const cancelled = [];
  const pendingRejectors = [];
  const http = {
    newCookieContext: () => cookieContext,
    request(_method, url, options) {
      return new Promise((_resolve, reject) => {
        pendingRejectors.push(reject);
        options.cancellerReceiver(() => {
          cancelled.push(url);
          reject(new Error("cancelled"));
        });
      });
    },
  };
  const fetcher = new SessionedFetcher({ http, io: fakeIO(), tempFiles: fakeTempFiles() });
  const first = fetcher.request("GET", "https://example.com/1").catch(() => {});
  const second = fetcher.request("GET", "https://example.com/2").catch(() => {});

  fetcher.cancelAll();
  await Promise.all([first, second]);
  await fetcher.dispose();
  await fetcher.dispose();

  assert.equal(pendingRejectors.length, 2);
  assert.deepEqual(cancelled, ["https://example.com/1", "https://example.com/2"]);
  assert.equal(cookieContext.disposeCalls, 1);
});

test("candidate-specific status mapping handles a 502 without retry", async () => {
  const { SessionedFetcher, ResultCode } = loadFetcher();
  const { http, calls } = fakeHTTP({
    status: 502,
    contentType: "text/html",
    body: "<script>temporarily unavailable</script>",
    finalURL: "https://ieeexplore.ieee.org/stampPDF/getPDF.jsp?tag=1&tag=1",
  });
  const fetcher = new SessionedFetcher({ http, io: fakeIO(), tempFiles: fakeTempFiles() });

  await assert.rejects(fetcher.download(ieeeCandidate()), (error) => {
    assert.equal(error.code, ResultCode.SESSION_NOT_ESTABLISHED);
    assert.equal("body" in error.details, false);
    return true;
  });
  assert.equal(calls.length, 1);
});

test("download forwards provider request options without leaking a hard-coded provider ID", async () => {
  const { SessionedFetcher, ResultCode } = loadFetcher();
  const calls = [];
  const http = {
    newCookieContext: () => ({ id: 91, dispose() {} }),
    async request(method, url, options) {
      calls.push({ method, url, options });
      const error = new Error("forbidden");
      error.status = 403;
      throw error;
    },
  };
  const fetcher = new SessionedFetcher({ http, io: fakeIO(), tempFiles: fakeTempFiles() });
  const candidate = {
    providerID: "example",
    sourceURL: "https://example.org/article/1",
    attachmentTitle: "Example Full Text PDF",
    request: {
      method: "POST",
      url: "https://api.example.org/pdf/1",
      headers: { Authorization: "Bearer test" },
      timeout: 12000,
      successCodes: [200, 206],
      body: "request-body",
      errorCodes: { 403: ResultCode.NETWORK_REQUIRED },
    },
  };

  await assert.rejects(fetcher.download(candidate), (error) => {
    assert.equal(error.code, ResultCode.NETWORK_REQUIRED);
    assert.equal(error.details.providerID, "example");
    return true;
  });
  assert.equal(calls[0].method, "POST");
  assert.equal(calls[0].url, candidate.request.url);
  assert.equal(calls[0].options.headers.Authorization, "Bearer test");
  assert.equal(calls[0].options.timeout, 12000);
  assert.deepEqual([...calls[0].options.successCodes], [200, 206]);
  assert.equal(calls[0].options.body, "request-body");
  assert.equal(calls[0].options.responseType, "arraybuffer");
});

test("TempFileManager creates unique owned paths and disposes idempotently", async () => {
  const { TempFileManager } = loadFetcher();
  const io = fakeIO();
  const manager = new TempFileManager({
    io,
    pathUtils: fakePathUtils(),
    random: () => "fixed",
  });

  const first = await manager.createPDFPath();
  const second = await manager.createPDFPath();
  await manager.remove("C:/Temp/not-owned.pdf");
  await manager.remove(first);
  await manager.dispose();
  await manager.dispose();

  assert.notEqual(first, second);
  assert.match(first, /\.pdf$/);
  const removals = io.calls.filter((call) => call.operation === "remove");
  assert.equal(removals.length, 2);
  assert.equal(removals[0].path, first);
  assert.equal(removals[0].options.ignoreAbsent, true);
  assert.equal(removals[1].options.recursive, true);
  assert.equal(removals[1].options.ignoreAbsent, true);
});
