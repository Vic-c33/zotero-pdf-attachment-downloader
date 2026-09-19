if (!PDFAD) {
  PDFAD = {};
}

PDFAD.init = async function (context) {
  if (PDFAD.lifecycle) return;

  PDFAD.context = context;
  const modules = ["content/lifecycle.js"];
  for (const path of modules) {
    context.Services.scriptloader.loadSubScript(context.rootURI + path);
  }

  PDFAD.lifecycle = new PDFAD.PluginLifecycle(context);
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
