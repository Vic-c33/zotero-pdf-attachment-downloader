if (!PDFAD) {
  PDFAD = {};
}

PDFAD.init = async function (context) {
  if (PDFAD.lifecycle) return;

  PDFAD.context = context;
  const modules = [
    "content/errors.js",
    "content/batch-summary.js",
    "content/providers/registry.js",
    "content/item-eligibility.js",
    "content/providers/arxiv.js",
    "content/providers/ieee.js",
    "content/temp-file-manager.js",
    "content/sessioned-fetcher.js",
    "content/pdf-validator.js",
    "content/attachment-importer.js",
    "content/progress-reporter.js",
    "content/queue.js",
    "content/command.js",
    "content/tag-trigger.js",
    "content/ui/toolbar.js",
    "content/ui/context-menu.js",
    "content/ui/shortcut.js",
    "content/lifecycle.js",
  ];
  for (const path of modules) {
    context.Services.scriptloader.loadSubScript(context.rootURI + path);
  }

  PDFAD.lifecycle = new PDFAD.PluginLifecycle(context);
  await PDFAD.lifecycle.startup();
};

PDFAD.addToWindow = async function (win) {
  if (!PDFAD.lifecycle) return;
  await PDFAD.lifecycle.addToWindow(win);
};

PDFAD.removeFromWindow = async function (win) {
  if (!PDFAD.lifecycle) return;
  await PDFAD.lifecycle.removeFromWindow(win);
};

PDFAD.shutdown = async function () {
  if (!PDFAD.lifecycle) return;
  await PDFAD.lifecycle.shutdown();
  PDFAD.lifecycle = null;
  PDFAD.context = null;
};
