import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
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

test("builds an allowlisted XPI with the root MIT license", () => {
  const build = runPowerShell("scripts/build.ps1");
  assert.equal(build.status, 0, commandOutput(build));

  const inspection = runPowerShell("scripts/check-package.ps1");
  assert.equal(inspection.status, 0, commandOutput(inspection));
  assert.match(inspection.stdout, /^PACKAGE_CHECK=PASS$/m);
  assert.match(
    inspection.stdout,
    /^XPI_PATH=.*[\\/]dist[\\/]pdf-attachment-downloader-0\.1\.0\.xpi$/m,
  );

  const archivePath = path.join(repoRoot, "dist", "pdf-attachment-downloader-0.1.0.xpi");
  const escapedArchivePath = archivePath.replaceAll("'", "''");
  const packagedLicense = spawnSync(
    "powershell.exe",
    ["-NoProfile", "-Command", `
      Add-Type -AssemblyName System.IO.Compression.FileSystem
      $archive = [System.IO.Compression.ZipFile]::OpenRead('${escapedArchivePath}')
      try {
        $entry = $archive.GetEntry('LICENSE')
        if ($null -eq $entry) { throw 'LICENSE missing at XPI root' }
        $reader = New-Object System.IO.StreamReader($entry.Open())
        try { [Console]::Write($reader.ReadToEnd()) }
        finally { $reader.Dispose() }
      }
      finally { $archive.Dispose() }
    `],
    { cwd: repoRoot, encoding: "utf8" },
  );
  assert.equal(packagedLicense.status, 0, commandOutput(packagedLicense));
  assert.equal(
    packagedLicense.stdout,
    readFileSync(path.join(repoRoot, "LICENSE"), "utf8").replace(/\r\n?/g, "\n"),
  );
});
