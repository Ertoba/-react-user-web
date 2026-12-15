import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";
import * as paymentState from "../src/helper-functions/keepzPaymentState.mjs";

const source = fs.readFileSync(new URL("../src/hooks/useKeepzPayment.js", import.meta.url), "utf8")
  .replace(/^import\s+[\s\S]*?;\r?\n/gm, "")
  .replace("export default function", "function");
const url = "https://app.keepz.me/pay?fixture=local";

function fixture(status, { savedOrder = false, storage = new Map(), returnOrder, recovered, intentError, choices = null } = {}) {
  let cursor = 0;
  let mounting = true;
  const slots = [];
  const effects = [];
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
    window: { localStorage: winStorage, addEventListener() {}, setTimeout() {}, location: { assign: (url) => calls.push(`navigate:${url}`) } },
    document: { addEventListener() {} },
    getToken: () => choices ? "fixture-user-token" : null,
    getGuestId: () => "guest",
    useSelector: () => null,
    useRouter: () => ({
      pathname: returnOrder ? "/checkout" : "/home",
      query: { keepz_order: returnOrder },
      events: { on() {} },
    }),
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
      recover: async () => recovered ?? null,
      savedCards: async () => choices,
      intent: async ({ orderId }, _signal, choice) => {
        calls.push(`intent:${orderId}`);
        if (intentError) throw intentError;
        if (choice?.saved_card_id) {
          calls.push(JSON.stringify(choice));
          return { order_id: orderId, state: "pending" };
        }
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
  return { hook, render, calls, storage };
}


test("fresh pending order redirects once without opening the sheet", async () => {
  const f = fixture({ order_id: 901, state: "active" });
  await Promise.all([f.hook.openForOrder(901, 5), f.hook.openForOrder(901, 5)]);
  assert.equal(f.render().open, false);
  assert.deepEqual(f.calls, ["intent:901", "status:901", `navigate:${url}`]);
});

test("saved cards wait for an explicit purchase at the displayed total", async () => {
  const f = fixture(null, { choices: { amount: 25.5, currency: "GEL", cards: [{ id: "fixture-card" }] } });
  await f.hook.openForOrder(901, 5);
  assert.equal(f.render().open, true);
  assert.equal(f.render().cardChoices.cards[0].id, "fixture-card");
  assert.deepEqual(f.calls, []);
  await f.render().payFromCardChoices({ id: "fixture-card" });
  assert.deepEqual(f.calls, ["intent:901", JSON.stringify({
    saved_card_id: "fixture-card", expected_amount: 25.5, expected_currency: "GEL",
  })]);
  assert.equal(f.render().state, "pending");
});

test("pending status gates navigation and hidden progress", async () => {
  let resolve;
  const f = fixture(new Promise((done) => { resolve = done; }));
  const result = f.hook.openForOrder(901, 5);
  while (!f.calls.includes("status:901")) await Promise.resolve();
  f.hook.resume();
  assert.equal(f.render().open, false);
  assert.equal(f.render().openingOrder, true);
  resolve({ order_id: 901, state: "active" });
  await result;
  assert.equal(f.render().openingOrder, false);
  assert.equal(f.render().open, false);
});

test("unknown, paid and mismatched orders never redirect", async () => {
  for (const status of [
    { order_id: 901, state: "unknown" },
    { order_id: 901, state: "paid" },
    { order_id: 902, state: "active" },
  ]) {
    const f = fixture(status);
    await f.hook.openForOrder(901, 5);
    assert.equal(f.render().open, true);
    assert.deepEqual(f.calls, ["intent:901", "status:901"]);
  }
});

test("home silently restores a recent order and offers manual resume", async () => {
  const f = fixture({ order_id: 901, state: "active" }, { savedOrder: true });
  await f.hook.refresh();
  assert.equal(f.render().open, false);
  assert.equal(f.render().hasPending, true);
  f.hook.resume();
  assert.equal(f.render().open, true);
  assert.deepEqual(f.calls, ["status:901"]);
});

test("old hints retire without a status call or a new order", async () => {
  for (const savedAt of [undefined, Date.now() - paymentState.KEEPZ_HINT_TTL_MS]) {
    const storage = new Map([[paymentState.KEEPZ_PENDING_KEY,
      JSON.stringify({ method: "keepz", orderId: "100058", savedAt })]]);
    const f = fixture({}, { storage });
    await f.hook.discover();
    assert.equal(f.render().open, false);
    assert.equal(f.render().hasPending, false);
    assert.deepEqual(f.calls, []);
  }
});

test("server discovery does not reopen a dismissed home sheet", async () => {
  const f = fixture({ order_id: 901, state: "unknown" }, { recovered: { order_id: 901 } });
  await f.hook.discover();
  await f.hook.refresh();
  assert.equal(f.render().open, false);
  assert.equal(f.render().hasPending, true);
  assert.ok(f.calls.every((call) => call === "status:901"));
});

test("only a matching return opens, and X survives a reload without cancellation", async () => {
  const status = { order_id: 901, state: "active" };
  const f = fixture(status, { savedOrder: true, returnOrder: "901" });
  await f.hook.refresh();
  assert.equal(f.render().open, true);
  f.hook.close();
  const next = fixture(status, { storage: f.storage, returnOrder: "901" });
  await next.hook.refresh();
  assert.equal(next.render().open, false);
  assert.equal(next.render().hasPending, true);
  assert.deepEqual(next.calls, ["status:901"]);
  assert.equal(fixture(status, { savedOrder: true, returnOrder: "902" }).render().open, false);
});

test("a local split rejection keeps retry distinct from an ambiguous initialization", async () => {
  for (const order_id of [901, 902]) {
    const f = fixture(null, { intentError: { response: { status: 422,
      data: { order_id, state: "not_started", reason: "split_unavailable" } } } });
    await f.hook.openForOrder(901, 5);
    assert.equal(f.render().open, true);
    assert.equal(f.render().state, order_id === 901 ? "ready" : "unknown");
    assert.deepEqual(f.calls, ["intent:901"]);
  }
});

test("failed initialization opens recovery, never another attempt", async () => {
  const f = fixture({ get state() { throw Error("status unavailable"); }, order_id: 901 });
  await f.hook.openForOrder(901, 5);
  assert.equal(f.render().open, true);
  assert.match(f.render().error, /Payment status is unavailable/);
  assert.deepEqual(f.calls, ["intent:901", "status:901"]);
});

test("closing or leaving during initialization prevents late navigation", async () => {
  let resolve;
  const f = fixture(new Promise((done) => { resolve = done; }));
  const result = f.hook.openForOrder(901, 5);
  while (!f.calls.includes("status:901")) await Promise.resolve();
  f.hook.close();
  resolve({ order_id: 901, state: "active" });
  await result;
  assert.equal(f.render().open, false);
  assert.equal(f.render().openingOrder, false);
  assert.deepEqual(f.calls, ["intent:901", "status:901"]);
});
