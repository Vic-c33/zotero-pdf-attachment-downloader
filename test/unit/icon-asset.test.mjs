import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

test("Bootstrap download icon is adapted for Zotero theme coloring", () => {
  const svg = fs.readFileSync("skin/download-pdf.svg", "utf8");

  assert.match(svg, /viewBox="0 0 16 16"/);
  assert.doesNotMatch(svg, /\b(?:width|height|class)="/);
  assert.doesNotMatch(svg, /currentColor/);

  const paths = [...svg.matchAll(/<path\b[^>]*>/g)].map((match) => match[0]);
  assert.equal(paths.length, 2);
  for (const path of paths) {
    assert.match(path, /fill="context-fill"/);
  }
});

test("Bootstrap download icon retains its source and MIT license notices", () => {
  const noticePath = "skin/THIRD_PARTY_NOTICES.txt";
  const licensePath = "skin/licenses/bootstrap-icons-LICENSE.txt";

  assert.equal(fs.existsSync(noticePath), true, `${noticePath} must exist`);
  assert.equal(fs.existsSync(licensePath), true, `${licensePath} must exist`);

  const notice = fs.readFileSync(noticePath, "utf8");
  const license = fs.readFileSync(licensePath, "utf8");
  assert.match(notice, /Bootstrap Icons "download"/);
  assert.match(notice, /https:\/\/icons\.getbootstrap\.com\/icons\/download\//);
  assert.match(notice, /License: MIT/);
  assert.match(license, /Copyright \(c\) 2019-2024 The Bootstrap Authors/);
  assert.match(license, /The above copyright notice and this permission notice/);
});
