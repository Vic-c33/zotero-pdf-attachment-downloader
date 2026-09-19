var PDFAD;

async function startup({ id, version, rootURI }) {
  Services.scriptloader.loadSubScript(rootURI + "content/plugin.js");
  await PDFAD.init({ id, version, rootURI, Zotero, Services, IOUtils, PathUtils });
  for (const win of Zotero.getMainWindows()) {
    if (win.ZoteroPane) await PDFAD.addToWindow(win);
  }
}

async function onMainWindowLoad({ window }) {
  await PDFAD.addToWindow(window);
}

async function onMainWindowUnload({ window }) {
  await PDFAD.removeFromWindow(window);
}

async function shutdown() {
  if (PDFAD) await PDFAD.shutdown();
  PDFAD = undefined;
}

function install() {}
function uninstall() {}
