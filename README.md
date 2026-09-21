# PDF Attachment Downloader

Independent Zotero 10.0.x plugin for manually downloading and validating PDF attachments for selected library items.

The first provider is IEEE. Downloads are manual-only and require the user to have working institutional access to the requested IEEE document. Support for other sources is intentionally deferred. This repository is unrelated to the sibling `zotero-reference` project and does not modify or depend on it.

## Current status

**Implementation complete; acceptance partial.**

The plugin runtime, IEEE provider pipeline, Zotero UI integrations, tests, and deterministic XPI packaging are implemented. Automated verification passes 71 tests, and real Zotero 10.0.3 acceptance covers all three triggers, attachment creation, duplicate skipping, mixed serial batches, three known IEEE samples, and an off-campus failure that created no attachment. A separately confirmed institution-unsubscribed IEEE sample was unavailable and remains `not_run`, so this is not a full access-boundary acceptance claim. The final post-review build includes additional automated fixes for cancellation, duplicate prevention, cleanup isolation, and lifecycle shutdown; its real-Zotero smoke test has not been rerun.

See [implementation status](docs/IMPLEMENTATION_STATUS.md) and the [sanitized attachment acceptance result](docs/evidence/results/2026-09-18-zotero-plugin-acceptance.json) for the exact evidence boundary.

## Development

Node.js 24 is the development and test baseline. The project has no runtime npm dependencies.

Run the complete test suite:

```powershell
npm test
```

Build the installable XPI and inspect its allowlisted archive layout:

```powershell
npm run build
npm run check-package
```

The versioned package is written to `dist/pdf-attachment-downloader-0.1.0.xpi`. The archive contains only `manifest.json`, `bootstrap.js`, `content/`, `locale/`, and `skin/` at its root.

## Zotero lifecycle smoke test

Version 0.1.0 was installed from the built XPI in a dedicated `PDFAD-Dev` profile running Zotero 10.0.3. The profile uses a separate empty data directory, so lifecycle testing does not touch the primary Zotero library.

The smoke test covered installation, the toolbar button, eligible-only context menu visibility, shortcut guards, missing-selection handling, light and dark icon rendering, disable/enable cleanup and deduplication, and uninstall cleanup after a full profile restart. After cleanup passed, the same XPI was reinstalled for attachment acceptance testing. The sanitized machine-readable result is in `docs/evidence/results/2026-09-18-zotero-lifecycle-smoke.json`.

For local testing, install the XPI through **Tools → Plugins → Install Plugin From File** in a dedicated Zotero profile. Do not use a normal profile or primary library for destructive lifecycle and attachment tests.

## Documentation

- `docs/specs/`: approved design material and later revisions
- `docs/specs/2026-09-11-pdf-attachment-downloader-design.md`: section 10 tracks future source providers
- `docs/research/`: background research and alternatives considered
- `docs/evidence/`: notes about validation evidence
- `docs/superpowers/plans/`: implementation and repository plans

Raw Zotero debug exports are stored locally under `docs/evidence/raw/` but are intentionally excluded from Git because they can contain unrelated runtime data.
