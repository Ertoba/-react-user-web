import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";
import * as paymentState from "../src/helper-functions/keepzPaymentState.mjs";

const source = fs.readFileSync(new URL("../src/hooks/useKeepzPayment.js", import.meta.url), "utf8")
  .replace(/^import\s+[\s\S]*?;\n/gm, "")
  .replace("export default function", "function");
const url = "https://app.keepz.me/pay?fixture=local";

function fixture(status, { savedOrder = false } = {}) {
  let cursor = 0;
  let mounting = true;
  const slots = [];
  const effects = [];
  const storage = new Map();
  const calls = [];
  const winStorage = {
    getItem: (key) => storage.get(key),
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  };
  if (savedOrder) paymentState.savePendingKeepz(winStorage, { orderId: "901", moduleId: "5" });
  const loadHook = vm.runInNewContext(source + "\nuseKeepzPayment;", {
    ...paymentState,
    AbortController,
    URLSearchParams,
    window: { localStorage: winStorage, addEventListener() {}, setTimeout() {} },
    document: { addEventListener() {} },
    getToken: () => null,
    getGuestId: () => "guest",
    useSelector: () => null,
    useRouter: () => ({ query: {}, events: { on() {} } }),
    useQueryClient: () => ({ invalidateQueries() {} }),
    useCallback: (fn) => fn,
    useEffect: (fn) => { if (mounting) effects.push(fn); },
    useRef(value) {
      const i = cursor++;
      return (slots[i] ??= { current: value });
    },
    useState(value) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = value;
      return [slots[i], (next) => {
        slots[i] = typeof next === "function" ? next(slots[i]) : next;
      }];
    },
    keepzPaymentService: {
      recover: async () => null,
      intent: async ({ orderId }) => {
        calls.push(`intent:${orderId}`);
        return { order_id: orderId, checkoutUrl: url };
      },
      status: async ({ orderId }) => {
        calls.push(`status:${orderId}`);
        return await status;
      },
    },
  });
  function render() {
    cursor = 0;
    return loadHook();
  }
  const hook = render();
  mounting = false;
  effects.forEach((effect) => effect());
  return { hook, render, calls };
}

test("new Keepz order mounts the existing checkout URL on the first confirmation", async () => {
  const f = fixture({ order_id: 901, state: "active" });
  await f.hook.openForOrder(901, 5);
  assert.equal(f.render().open, true);
  assert.equal(f.render().frameUrl, url);
  assert.deepEqual(f.calls, ["intent:901", "status:901"]);
});

test("new order keeps the recovery sheet hidden while the status request is pending", async () => {
  let resolve;
  const f = fixture(new Promise((done) => { resolve = done; }));
  const payment = f.hook.openForOrder(901, 5);
  while (!f.calls.includes("status:901")) await Promise.resolve();
  assert.equal(f.render().openingOrder, true);
  assert.equal(f.render().open, false);
  assert.equal(f.render().frameUrl, null);
  f.hook.resume();
  await f.hook.openForOrder(901, 5);
  assert.equal(f.render().open, false);

  resolve({ order_id: 901, state: "active" });
  await payment;
  assert.equal(f.render().openingOrder, false);
  assert.equal(f.render().open, true);
  assert.equal(f.render().frameUrl, url);
  assert.deepEqual(f.calls, ["intent:901", "status:901"]);
});

test("failed initialization opens the recovery sheet rather than leaving checkout busy", async () => {
  let reject;
  const f = fixture(new Promise((_, fail) => { reject = fail; }));
  const payment = f.hook.openForOrder(901, 5);
  while (!f.calls.includes("status:901")) await Promise.resolve();
  reject(new Error("status offline"));
  await payment;
  assert.equal(f.render().openingOrder, false);
  assert.equal(f.render().open, true);
  assert.equal(f.render().frameUrl, null);
  assert.match(f.render().error, /Payment status is unavailable/);
});

test("existing saved order remains opt-in", async () => {
  const f = fixture({ order_id: 901, state: "active" }, { savedOrder: true });
  await f.hook.refresh();
  assert.equal(f.render().frameUrl, null);
  assert.deepEqual(f.calls, ["status:901"]);
  await f.hook.openPaymentFrame();
  assert.equal(f.render().frameUrl, url);
});

test("unknown, paid, or mismatched order status does not mount the checkout frame", async () => {
  for (const status of [
    { order_id: 901, state: "unknown" },
    { order_id: 901, state: "paid" },
    { order_id: 902, state: "active" },
  ]) {
    const f = fixture(status);
    await f.hook.openForOrder(901, 5);
    assert.equal(f.render().frameUrl, null);
  }
});

test("closing the sheet before status returns does not reopen or mount a frame", async () => {
  let resolve;
  const f = fixture(new Promise((done) => { resolve = done; }));
  const payment = f.hook.openForOrder(901, 5);
  while (!f.calls.includes("status:901")) await Promise.resolve();
  f.hook.close();
  resolve({ order_id: 901, state: "active" });
  await payment;
  assert.equal(f.render().open, false);
  assert.equal(f.render().openingOrder, false);
  assert.equal(f.render().frameUrl, null);
});
