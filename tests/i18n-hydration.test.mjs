import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const source = fs.readFileSync(
  new URL("../src/language/i18n.js", import.meta.url),
  "utf8"
);
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
}).outputText;

function initialize(saved, browser = true) {
  const exports = {};
  const calls = { reads: 0, initial: null, changes: [] };
  const i18n = {
    use: () => i18n,
    init: (options) => {
      calls.initial = options.lng;
    },
    changeLanguage: (language) => {
      calls.changes.push(language);
    },
  };
  const globals = {
    exports,
    require(name) {
      if (name === "i18next") return i18n;
      if (name === "react-i18next") return { initReactI18next: {} };
      if (name === "./en") return { english: {} };
      if (name === "./ka") return { georgian: {} };
      if (name === "./ru") return { russian: {} };
      throw new Error("Unexpected i18n fixture import");
    },
  };
  if (browser)
    globals.window = {
      localStorage: {
        getItem() {
          calls.reads += 1;
          return saved;
        },
      },
    };
  vm.runInNewContext(compiled, globals);
  return { calls, restore: exports.restoreSavedLanguage };
}

test("SSR and first browser render are identical even with another saved language", () => {
  const server = initialize(null, false);
  const browser = initialize('"en"');
  assert.equal(server.calls.initial, "ka");
  assert.equal(browser.calls.initial, server.calls.initial);
  assert.equal(browser.calls.reads, 0);
  assert.deepEqual(browser.calls.changes, []);
  browser.restore();
  assert.deepEqual(browser.calls.changes, ["en"]);
  server.restore();
  assert.deepEqual(server.calls.changes, []);
});

test("hydrated preference restoration is allowlisted and corrupt storage is safe", () => {
  for (const [saved, expected] of [
    ['"ka"', "ka"],
    ['"ru"', "ru"],
    ['"en"', "en"],
    ['"javascript"', "ka"],
    ["malformed", "ka"],
    [null, "ka"],
  ]) {
    const fixture = initialize(saved);
    fixture.restore();
    assert.deepEqual(fixture.calls.changes, [expected]);
  }
});
