import test from "node:test";
import assert from "node:assert/strict";

import { loadScripts } from "../helpers/load-scripts.mjs";

function setup(platform = "Win32") {
  const listeners = new Map();
  const win = {
    navigator: { platform },
    addEventListener(type, listener, capture) {
      listeners.set(type, { listener, capture });
    },
    removeEventListener(type, listener, capture) {
      const current = listeners.get(type);
      if (current && current.listener === listener && current.capture === capture) {
        listeners.delete(type);
      }
    },
  };
  const command = {
    calls: [],
    runSelected(value) {
      this.calls.push(value);
    },
  };
  const { ShortcutIntegration } = loadScripts(["content/ui/shortcut.js"]);
  const shortcut = new ShortcutIntegration({ win, command });
  shortcut.mount();
  return { shortcut, win, command, listeners };
}

function event(overrides = {}) {
  let prevented = 0;
  return {
    key: "d",
    ctrlKey: true,
    altKey: true,
    metaKey: false,
    shiftKey: false,
    repeat: false,
    isComposing: false,
    target: {
      tagName: "DIV",
      isContentEditable: false,
      closest: () => null,
    },
    preventDefault() {
      prevented += 1;
    },
    get prevented() {
      return prevented;
    },
    ...overrides,
  };
}

test("Windows and Linux shortcut accepts lowercase and uppercase D", () => {
  const { command, listeners } = setup("Win32");
  const first = event({ key: "d" });
  const second = event({ key: "D" });

  listeners.get("keydown").listener(first);
  listeners.get("keydown").listener(second);

  assert.equal(command.calls.length, 2);
  assert.equal(first.prevented, 1);
  assert.equal(second.prevented, 1);
  assert.equal(listeners.get("keydown").capture, true);
});

test("macOS shortcut requires Command+Option+D", () => {
  const { command, listeners } = setup("MacIntel");
  const accepted = event({ ctrlKey: false, metaKey: true });
  const rejected = event({ ctrlKey: true, metaKey: false });

  listeners.get("keydown").listener(accepted);
  listeners.get("keydown").listener(rejected);

  assert.equal(command.calls.length, 1);
  assert.equal(accepted.prevented, 1);
  assert.equal(rejected.prevented, 0);
});

test("shortcut rejects wrong modifiers, repeat, composition, and editable targets", () => {
  const { command, listeners } = setup();
  const rejected = [
    event({ altKey: false }),
    event({ shiftKey: true }),
    event({ metaKey: true }),
    event({ key: "x" }),
    event({ repeat: true }),
    event({ isComposing: true }),
  ];
  for (const tagName of [
    "INPUT",
    "TEXTAREA",
    "SEARCH-TEXTBOX",
    "QUICK-SEARCH-TEXTBOX",
    "MENULIST",
  ]) {
    rejected.push(event({ target: { tagName, isContentEditable: false, closest: () => null } }));
  }
  rejected.push(
    event({ target: { tagName: "DIV", isContentEditable: true, closest: () => null } }),
  );
  rejected.push(
    event({
      target: { tagName: "SPAN", isContentEditable: false, closest: () => ({}) },
    }),
  );

  for (const value of rejected) listeners.get("keydown").listener(value);

  assert.equal(command.calls.length, 0);
  assert.equal(rejected.every((value) => value.prevented === 0), true);
});

test("unmount removes the exact capture listener and is idempotent", () => {
  const { shortcut, listeners } = setup();

  shortcut.mount();
  shortcut.unmount();
  shortcut.unmount();

  assert.equal(listeners.has("keydown"), false);
});
