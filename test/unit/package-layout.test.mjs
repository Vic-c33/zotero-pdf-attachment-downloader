import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import test from "node:test";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

function runPowerShell(script) {
  return spawnSync(
    "powershell.exe",
    ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script],
    { cwd: repoRoot, encoding: "utf8" },
  );
}

function commandOutput(result) {
  return [result.stdout, result.stderr].filter(Boolean).join("\n");
}

test("builds an allowlisted XPI and passes read-only package inspection", () => {
  const build = runPowerShell("scripts/build.ps1");
  assert.equal(build.status, 0, commandOutput(build));

  const inspection = runPowerShell("scripts/check-package.ps1");
  assert.equal(inspection.status, 0, commandOutput(inspection));
  assert.match(inspection.stdout, /^PACKAGE_CHECK=PASS$/m);
  assert.match(
    inspection.stdout,
    /^XPI_PATH=.*[\\/]dist[\\/]pdf-attachment-downloader-0\.1\.0\.xpi$/m,
  );
});
