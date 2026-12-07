import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("retained-cart enrollment marker is exclusive to Keepz, not all digital gateways", () => {
  const source = fs.readFileSync(new URL("../src/components/checkout/item-checkout/index.js", import.meta.url), "utf8");
  assert.match(source, /paymentMethod === "keepz" \? \{ "X-Mili-Checkout-Gateway": "keepz" \} : \{\}/);
});
