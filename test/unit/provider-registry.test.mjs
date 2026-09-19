import test from "node:test";
import assert from "node:assert/strict";

import { loadScripts } from "../helpers/load-scripts.mjs";

function provider(id, matches = true) {
  return {
    id,
    match: () => matches,
    resolve: async () => null,
    describeFailure: () => "failure",
  };
}

test("ProviderRegistry returns the first matching provider by priority", () => {
  const { ProviderRegistry } = loadScripts(["content/providers/registry.js"]);
  const registry = new ProviderRegistry();
  registry.register(provider("low"), 10);
  registry.register(provider("high"), 100);

  assert.equal(registry.find({}).id, "high");
});

test("ProviderRegistry preserves registration order for equal priorities", () => {
  const { ProviderRegistry } = loadScripts(["content/providers/registry.js"]);
  const registry = new ProviderRegistry();
  registry.register(provider("first"), 20);
  registry.register(provider("second"), 20);

  assert.equal(registry.find({}).id, "first");
});

test("ProviderRegistry returns null when no synchronous matcher returns true", () => {
  const { ProviderRegistry } = loadScripts(["content/providers/registry.js"]);
  const registry = new ProviderRegistry();
  registry.register(provider("false", false), 20);
  registry.register(provider("async", Promise.resolve(true)), 10);

  assert.equal(registry.find({}), null);
});

test("ProviderRegistry rejects duplicate IDs and incomplete contracts", () => {
  const { ProviderRegistry } = loadScripts(["content/providers/registry.js"]);
  const registry = new ProviderRegistry();
  registry.register(provider("ieee"));

  assert.throws(() => registry.register(provider("ieee")));
  for (const missing of ["id", "match", "resolve", "describeFailure"]) {
    const incomplete = provider(`missing-${missing}`);
    delete incomplete[missing];
    assert.throws(() => new ProviderRegistry().register(incomplete));
  }
});
