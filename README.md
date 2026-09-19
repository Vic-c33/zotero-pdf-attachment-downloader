# PDF Attachment Downloader

Independent Zotero 10.0.x plugin for manually downloading and validating PDF attachments for selected library items.

The first provider is IEEE. Downloads are manual-only and require the user to have working institutional access to the requested IEEE document. Support for other sources is intentionally deferred. This repository is unrelated to the sibling `zotero-reference` project and does not modify or depend on it.

## Current status

The plugin runtime, IEEE provider pipeline, Zotero UI integrations, tests, and deterministic XPI packaging are implemented on the development branch.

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

## Documentation

- `docs/specs/`: approved design material and later revisions
- `docs/research/`: background research and alternatives considered
- `docs/evidence/`: notes about validation evidence
- `docs/superpowers/plans/`: implementation and repository plans

Raw Zotero debug exports are stored locally under `docs/evidence/raw/` but are intentionally excluded from Git because they can contain unrelated runtime data.
