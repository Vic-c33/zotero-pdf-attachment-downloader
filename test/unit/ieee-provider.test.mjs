import test from "node:test";
import assert from "node:assert/strict";

import { fakeItem, fakeResponse, fakeSession } from "../helpers/fakes.mjs";
import { loadScripts } from "../helpers/load-scripts.mjs";

function createProvider() {
  const PDFAD = loadScripts(["content/errors.js", "content/providers/ieee.js"]);
  return { provider: new PDFAD.IEEEProvider(), ...PDFAD };
}

function crossrefMessage(overrides = {}) {
  return {
    DOI: "10.1109/ACCESS.2025.3532853",
    publisher: "IEEE",
    member: "https://id.crossref.org/member/263",
    resource: {
      primary: { URL: "https://ieeexplore.ieee.org/document/10849561/" },
    },
    link: [],
    ...overrides,
  };
}

function crossrefResponse(message) {
  return fakeResponse(200, { status: "ok", message });
}

test("direct IEEE URL and accepted Extra keys construct trusted candidates", async () => {
  const { provider } = createProvider();
  const cases = [
    fakeItem({ url: "https://ieeexplore.ieee.org/document/10849561/" }),
    fakeItem({ extra: "IEEE Article Number: 10849561" }),
    fakeItem({ extra: "arnumber=10849561" }),
  ];

  for (const item of cases) {
    assert.equal(provider.match(item), true);
    const candidate = await provider.resolve(item, fakeSession());
    assert.deepEqual(JSON.parse(JSON.stringify(candidate)), {
      providerID: "ieee",
      articleNumber: "10849561",
      sourceURL: "https://ieeexplore.ieee.org/document/10849561",
      attachmentTitle: "IEEE Full Text PDF",
      request: {
        method: "GET",
        url: "https://ieeexplore.ieee.org/stampPDF/getPDF.jsp?tp=&arnumber=10849561&ref=",
        headers: { Referer: "https://ieeexplore.ieee.org/document/10849561" },
        timeout: 30000,
        successCodes: [200],
        errorCodes: { 502: "SESSION_NOT_ESTABLISHED" },
      },
    });
  }
});

test("matching rejects lookalikes, arbitrary numbers, malformed IDs, and non-IEEE DOIs", () => {
  const { provider } = createProvider();
  const rejected = [
    fakeItem({ url: "https://ieeexplore.ieee.org.evil.example/document/10849561/" }),
    fakeItem({ url: "https://example.com/paper/10849561" }),
    fakeItem({ extra: "Some Number: 10849561" }),
    fakeItem({ extra: "IEEE Article Number:" }),
    fakeItem({ extra: "IEEE Article Number: 10849A61" }),
    fakeItem({ DOI: "10.1000/example" }),
    fakeItem({}),
  ];

  for (const item of rejected) assert.equal(provider.match(item), false);
});

test("conflicting direct identifiers fail without a network request", async () => {
  const { provider, ResultCode } = createProvider();
  const session = fakeSession();
  const item = fakeItem({
    url: "https://ieeexplore.ieee.org/document/10849561/",
    extra: "IEEE Article Number: 10745592\narnumber=11666578",
  });

  await assert.rejects(provider.resolve(item, session), (error) => {
    assert.equal(error.code, ResultCode.IDENTIFIER_RESOLUTION_FAILED);
    assert.equal("body" in error.details, false);
    return true;
  });
  assert.equal(session.calls.length, 0);
});

test("DOI redirect accepts only exact HTTPS IEEE document locations", async () => {
  const { provider } = createProvider();
  const session = fakeSession([
    fakeResponse(302, "", {
      Location: "https://ieeexplore.ieee.org/document/10849561/",
    }),
  ]);

  const candidate = await provider.resolve(
    fakeItem({ DOI: "10.1109/ACCESS.2025.3532853" }),
    session,
  );

  assert.equal(candidate.articleNumber, "10849561");
  assert.equal(session.calls.length, 1);
  assert.equal(session.calls[0].method, "GET");
  assert.equal(session.calls[0].url, "https://doi.org/10.1109/ACCESS.2025.3532853");
  assert.equal(session.calls[0].options.followRedirects, false);
});

test("invalid DOI redirects fall back to an exact Crossref lookup", async () => {
  const { provider } = createProvider();
  const session = fakeSession([
    fakeResponse(302, "", {
      Location: "https://ieeexplore.ieee.org.evil.example/document/10849561/",
    }),
    crossrefResponse(crossrefMessage({ DOI: "10.1109/access.2025.3532853" })),
  ]);

  const candidate = await provider.resolve(
    fakeItem({ DOI: "10.1109/ACCESS.2025.3532853" }),
    session,
  );

  assert.equal(candidate.articleNumber, "10849561");
  assert.equal(
    session.calls[1].url,
    "https://api.crossref.org/works/10.1109%2FACCESS.2025.3532853",
  );
});

test("Crossref accepts IEEE publisher or member ownership and one deduplicated article number", async () => {
  const ownershipCases = [
    { publisher: "Institute of Electrical and Electronics Engineers (IEEE)", member: "other" },
    { publisher: "Other Publisher", member: "263" },
    { publisher: "Other Publisher", member: "https://id.crossref.org/member/263" },
  ];

  for (const ownership of ownershipCases) {
    const { provider } = createProvider();
    const message = crossrefMessage({
      ...ownership,
      resource: {
        primary: { URL: "https://ieeexplore.ieee.org/document/10849561/" },
      },
      link: [
        { URL: "https://ieeexplore.ieee.org/document/10849561" },
        { URL: "https://example.com/no-article-number" },
      ],
    });
    const session = fakeSession([new Error("redirect failed"), crossrefResponse(message)]);

    const candidate = await provider.resolve(
      fakeItem({ DOI: "10.1109/ACCESS.2025.3532853" }),
      session,
    );
    assert.equal(candidate.articleNumber, "10849561");
  }
});

test("Crossref rejects mismatched DOI, non-IEEE ownership, missing IDs, and conflicting IDs", async () => {
  const cases = [
    crossrefMessage({ DOI: "10.1109/DIFFERENT" }),
    crossrefMessage({
      publisher: "Other Publisher",
      member: "999",
      resource: { primary: { URL: "https://example.com/document/10849561/" } },
    }),
    crossrefMessage({ resource: { primary: { URL: "https://ieeexplore.ieee.org/about" } } }),
    crossrefMessage({
      link: [{ URL: "https://ieeexplore.ieee.org/document/10745592/" }],
    }),
  ];

  for (const message of cases) {
    const { provider, ResultCode } = createProvider();
    const session = fakeSession([
      fakeResponse(500),
      crossrefResponse(message),
    ]);
    await assert.rejects(
      provider.resolve(fakeItem({ DOI: "10.1109/ACCESS.2025.3532853" }), session),
      (error) => {
        assert.equal(error.code, ResultCode.IDENTIFIER_RESOLUTION_FAILED);
        assert.equal("body" in error.details, false);
        return true;
      },
    );
  }
});

test("missing reliable identifiers fail with a stable code and message ID", async () => {
  const { provider, ResultCode } = createProvider();

  await assert.rejects(provider.resolve(fakeItem({}), fakeSession()), (error) => {
    assert.equal(error.code, ResultCode.MISSING_IDENTIFIER);
    assert.equal(
      provider.describeFailure(error),
      "pdf-attachment-downloader-missing-identifier",
    );
    return true;
  });
  assert.equal(
    provider.describeFailure(new Error("unknown")),
    null,
  );
});

test("provider-specific failure descriptions do not mask download-stage errors", () => {
  const { provider, PluginError, ResultCode } = createProvider();
  const error = new PluginError("download failed", {
    code: ResultCode.SESSION_NOT_ESTABLISHED,
    stage: "download",
  });

  assert.equal(provider.describeFailure(error), null);
});
