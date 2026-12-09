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

function fixture({ saved = null, presetOnly = true } = {}) {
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
    setTimeout() {}, clearTimeout() {},
  });
  const tree = exported.default({ presetOnly, deliveryTip: 0, setDeliveryTip: (amount) => writes.push(amount) });
  effects.forEach((fn) => fn());
  const find = (node, fn) => Array.isArray(node) ? node.flatMap((child) => find(child, fn))
    : node && typeof node === "object" ? [...(fn(node) ? [node] : []), ...find(node.children, fn)] : [];
  return { buttons: find(tree, (n) => n.type === "Button"), writes, tree, find };
}

test("order checkout defaults to no tip and only offers four positive values", () => {
  const f = fixture();
  assert.deepEqual(Array.from(f.buttons, (button) => button.children[0]), ["Not Now", "5 ₾", "10 ₾", "15 ₾", "20 ₾"]);
  assert.equal(f.buttons[0].props["aria-pressed"], true);
  f.buttons[4].props.onClick();
  f.buttons[0].props.onClick();
  assert.deepEqual(f.writes, [20, 0]);
  assert.equal(f.find(f.tree, (n) => n.type === "Stack" && n.props?.sx?.flexWrap === "wrap").length, 1);
  assert.match(read("../src/components/checkout/item-checkout/index.js"), /<DeliveryManTip\s+presetOnly\b/);
});

test("out-of-policy stored tips never add a fee to order checkout", () => {
  for (const saved of ["40", "2", "-5", "custom"]) assert.deepEqual(fixture({ saved }).writes, []);
  assert.deepEqual(fixture({ saved: "15" }).writes, [15]);
});

test("other screens retain custom tip entry", () => {
  assert.ok(fixture({ presetOnly: false }).buttons.some((button) => button.children[0] === "Custom"));
});
