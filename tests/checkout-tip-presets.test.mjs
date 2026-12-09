import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const source = read("../src/components/checkout/DeliveryManTip.js");
const js = ts.transpileModule(source, {
  compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS },
}).outputText;

function fixture({ orderCheckout = true, saved = null } = {}) {
  const writes = [], effects = [];
  const fallbackTheme = new Proxy({}, { get: () => "fixture" });
  const colors = { palette: {
    background: fallbackTheme, neutral: fallbackTheme, text: fallbackTheme,
    primary: fallbackTheme, whiteContainer: fallbackTheme,
  } };
  const createElement = (type, props, ...children) => ({ type, props, children });
  const modules = {
    react: { default: { createElement }, useEffect: (fn) => effects.push(fn),
      useState: (value) => [value, () => {}] },
    "react-i18next": { useTranslation: () => ({ t: (label) => label }) },
    "@emotion/react": { useTheme: () => colors },
    "@mui/material": new Proxy({ alpha: () => "fixture" }, { get: (obj, prop) => obj[prop] ?? prop }),
    "helper-functions/CardHelpers": { getAmountWithSign: (amount) => `${amount} ₾` },
    "helper-functions/getToken": { getToken: () => null, getGuestId: () => "fixture" },
  };
  const exported = {};
  vm.runInNewContext(js, { exports: exported, require: (key) => modules[key] || {},
    window: { localStorage: { getItem: () => saved, setItem() {}, removeItem() {} } },
    setTimeout: (fn) => { fn(); }, clearTimeout() {},
  });
  const tree = exported.default({ orderCheckout, deliveryTip: 0, setDeliveryTip: (amount) => writes.push(amount) });
  effects.forEach((fn) => fn());
  const find = (node, fn) => Array.isArray(node) ? node.flatMap((child) => find(child, fn))
    : node && typeof node === "object" ? [...(fn(node) ? [node] : []), ...find(node.children, fn)] : [];
  return { writes, buttons: find(tree, (n) => n.type === "Button"), tree, find };
}

test("order checkout keeps 5, 10, 15 and 20 and restores custom entry", () => {
  const f = fixture();
  assert.deepEqual(Array.from(f.buttons, (button) => button.children[0]),
    ["Courier tip: Not now", "Custom", "5 ₾", "10 ₾", "15 ₾", "20 ₾"]);
  assert.match(read("../src/components/checkout/item-checkout/index.js"), /<DeliveryManTip\s+orderCheckout\b/);
  assert.match(read("../src/language/ka.js"), /"Courier tip: Not now": "ახლა არა"/);
});

test("existing custom saved amounts are restored", () => {
  assert.ok(fixture({ saved: "7" }).writes.includes(7));
});

test("other screens keep the original wording and custom entry", () => {
  const labels = fixture({ orderCheckout: false }).buttons.map((button) => button.children[0]);
  assert.ok(labels.includes("Not Now"));
  assert.ok(labels.includes("Custom"));
});
