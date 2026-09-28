import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import test from "node:test";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

function readMessage(locale, id) {
  const source = readFileSync(
    path.join(repoRoot, "locale", locale, "pdf-attachment-downloader.ftl"),
    "utf8",
  );
  const lines = source.split(/\r?\n/);
  const start = lines.findIndex((line) => line.startsWith(`${id} =`));
  assert.notEqual(start, -1, `${locale} is missing ${id}`);

  const value = lines[start].slice(lines[start].indexOf("=") + 1).trim();
  const attributes = {};
  for (let index = start + 1; index < lines.length; index += 1) {
    const match = lines[index].match(/^\s+\.([A-Za-z][\w-]*)\s*=\s*(.*)$/);
    if (!match) break;
    attributes[match[1]] = match[2];
  }
  return { value, attributes };
}

test("menu localization uses a label attribute so Zotero preserves icon children", () => {
  for (const locale of ["en-US", "zh-CN"]) {
    const message = readMessage(locale, "pdf-attachment-downloader-command");
    assert.equal(message.value, "", `${locale} must not replace menuitem children`);
    assert.ok(message.attributes.label, `${locale} must provide the menu label attribute`);
  }
});
