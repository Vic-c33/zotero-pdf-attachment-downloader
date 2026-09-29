import test from "node:test";
import assert from "node:assert/strict";

import { fakeItem } from "../helpers/fakes.mjs";
import { loadScripts } from "../helpers/load-scripts.mjs";

function createProvider() {
  const PDFAD = loadScripts(["content/errors.js", "content/providers/arxiv.js"]);
  return { provider: new PDFAD.ArxivProvider(), ...PDFAD };
}

test("a modern arXiv abstract URL produces a canonical latest-version candidate", async () => {
  const { provider } = createProvider();
  const item = fakeItem({ url: "http://arxiv.org/abs/2501.01234" });

  assert.equal(provider.match(item), true);
  assert.deepEqual(JSON.parse(JSON.stringify(await provider.resolve(item))), {
    providerID: "arxiv",
    arxivID: "2501.01234",
    sourceURL: "https://arxiv.org/abs/2501.01234",
    attachmentTitle: "arXiv Preprint PDF",
    request: {
      method: "GET",
      url: "https://arxiv.org/pdf/2501.01234",
      timeout: 30000,
      successCodes: [200],
    },
  });
});

test("versioned PDF URLs and legacy identifiers preserve the requested version", async () => {
  const { provider } = createProvider();
  const cases = [
    {
      url: "https://arxiv.org/pdf/2203.08232v2.pdf?download=1",
      arxivID: "2203.08232v2",
    },
    {
      url: "http://arxiv.org/abs/astro-ph/0603274v3",
      arxivID: "astro-ph/0603274v3",
    },
  ];

  for (const expected of cases) {
    const candidate = await provider.resolve(fakeItem({ url: expected.url }));
    assert.equal(candidate.arxivID, expected.arxivID);
    assert.equal(candidate.sourceURL, `https://arxiv.org/abs/${expected.arxivID}`);
    assert.equal(candidate.request.url, `https://arxiv.org/pdf/${expected.arxivID}`);
  }
});

test("archiveID, arXiv DOI, and Extra fields are reliable identifier sources", async () => {
  const { provider } = createProvider();
  const cases = [
    {
      fields: { archiveID: "arXiv:0706.0001v2" },
      arxivID: "0706.0001v2",
    },
    {
      fields: { DOI: "https://doi.org/10.48550/arXiv.2203.08232v1" },
      arxivID: "2203.08232v1",
    },
    {
      fields: { extra: "arXiv:2203.08232 [astro-ph.CO]\nversion: 2" },
      arxivID: "2203.08232v2",
    },
  ];

  for (const expected of cases) {
    const item = fakeItem(expected.fields);
    assert.equal(provider.match(item), true);
    assert.equal((await provider.resolve(item)).arxivID, expected.arxivID);
  }
});

test("matching rejects lookalikes, malformed identifiers, and unsupported paths", () => {
  const { provider } = createProvider();
  const rejected = [
    { url: "https://arxiv.org.evil.example/abs/2501.01234" },
    { url: "https://user@arxiv.org/abs/2501.01234" },
    { url: "https://arxiv.org:8443/abs/2501.01234" },
    { url: "ftp://arxiv.org/abs/2501.01234" },
    { url: "https://arxiv.org/html/2501.01234" },
    { url: "https://arxiv.org/abs/1412.12345" },
    { url: "https://arxiv.org/abs/1501.1234" },
    { url: "https://arxiv.org/abs/2501.00000" },
    { url: "https://arxiv.org/abs/2513.01234" },
    { archiveID: "arXiv:astro-ph/060327" },
    { archiveID: "arXiv:astro-ph/0613999" },
    { archiveID: "arXiv:astro-ph/2501001" },
    { archiveID: "arXiv:astro-ph/0704001" },
    { archiveID: "arXiv:astro-ph/9106001" },
    { archiveID: "arXiv:astro-ph/0612000" },
    { DOI: "10.1109/ACCESS.2025.3532853" },
    { extra: "Possible identifier 2501.01234" },
  ];

  for (const fields of rejected) {
    assert.equal(provider.match(fakeItem(fields)), false, JSON.stringify(fields));
  }
});

test("one explicit version wins over matching unversioned evidence", async () => {
  const { provider } = createProvider();
  const item = fakeItem({
    url: "https://arxiv.org/abs/2203.08232",
    archiveID: "arXiv:2203.08232v2",
    DOI: "10.48550/arXiv.2203.08232",
  });

  assert.equal((await provider.resolve(item)).arxivID, "2203.08232v2");
});

test("different base identifiers or explicit versions fail before download", async () => {
  const { provider, PluginError, ResultCode } = createProvider();
  const cases = [
    fakeItem({
      url: "https://arxiv.org/abs/2203.08232",
      archiveID: "arXiv:2501.01234",
    }),
    fakeItem({
      url: "https://arxiv.org/abs/2203.08232v1",
      archiveID: "arXiv:2203.08232v2",
    }),
    fakeItem({
      extra: "arXiv:2203.08232\nversion: 1\nversion: 2",
    }),
    fakeItem({
      extra: "arXiv:2203.08232 arXiv:2501.01234",
    }),
    fakeItem({
      extra: "arXiv:2203.08232v1 arXiv:2203.08232v2",
    }),
  ];

  for (const item of cases) {
    await assert.rejects(provider.resolve(item), (error) => {
      assert.equal(error instanceof PluginError, true);
      assert.equal(error.code, ResultCode.IDENTIFIER_RESOLUTION_FAILED);
      assert.equal(error.stage, "identifier");
      assert.equal(error.details.providerID, "arxiv");
      return true;
    });
  }
});

test("an unavailable archiveID field does not hide a valid arXiv URL", async () => {
  const { provider } = createProvider();
  const item = {
    getField(name) {
      if (name === "archiveID") throw new Error("field unavailable for this item type");
      if (name === "url") return "https://arxiv.org/abs/2501.01234";
      return "";
    },
  };

  assert.equal(provider.match(item), true);
  assert.equal((await provider.resolve(item)).arxivID, "2501.01234");
});

test("unpaired Extra version lines do not constrain a URL identifier", async () => {
  const { provider } = createProvider();
  const item = fakeItem({
    url: "https://arxiv.org/abs/2501.01234",
    extra: "version: 1\nversion: 2",
  });

  assert.equal((await provider.resolve(item)).arxivID, "2501.01234");
});
