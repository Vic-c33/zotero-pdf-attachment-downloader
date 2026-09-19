import fs from "node:fs";
import vm from "node:vm";

export function loadScripts(relativePaths, injected = {}) {
  const context = vm.createContext({
    PDFAD: {},
    URL,
    TextEncoder,
    TextDecoder,
    Uint8Array,
    ...injected,
  });

  for (const relativePath of relativePaths) {
    const source = fs.readFileSync(relativePath, "utf8");
    vm.runInContext(source, context, { filename: relativePath });
  }

  return context.PDFAD;
}
