import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import {
  KEEPZ_EMBED_ENABLED,
  KEEPZ_PENDING_KEY,
  KEEPZ_HINT_TTL_MS,
  KEEPZ_CHECKOUT_KEY,
  keepzPollDelay,
  normalizeKeepzState,
  canRetryKeepz,
  canReopenDeclinedKeepz,
  claimKeepzReturnReopen,
  isKeepzTerminal,
  readPendingKeepz,
  savePendingKeepz,
  setKeepzDismissed,
  clearPendingKeepz,
  getCheckoutIdempotencyKey,
  trustedKeepzCheckoutUrl,
  createSingleFlight,
} from "../src/helper-functions/keepzPaymentState.mjs";
import {
  cartQuantity,
  cartActionAllowed,
} from "../src/helper-functions/globalCart.mjs";

const storage = () => {
  const map = new Map();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, value),
    removeItem: (key) => map.delete(key),
  };
};

test("embedded payment remains disabled until PSP approval and browser acceptance", () =>
  assert.equal(KEEPZ_EMBED_ENABLED, false));

test("only a verified unstarted interrupted checkout may offer retry while pending", () => {
  const interrupted = { provider_error: "creation_interrupted", provider_status: "initial" };
  assert.equal(canRetryKeepz("pending", interrupted), true);
  assert.equal(canRetryKeepz("pending", { ...interrupted, provider_status: "processing" }), false);
  assert.equal(canRetryKeepz("pending", { provider_status: "initial" }), false);
  assert.equal(canRetryKeepz("unknown", interrupted), false);
  assert.equal(canRetryKeepz("review", interrupted), false);
  assert.equal(canRetryKeepz("ready"), true);
});

test("payment polling backs off and remains bounded", () => {
  assert.deepEqual(
    [0, 1, 2, 3, 4, 12].map(keepzPollDelay),
    [1500, 3000, 6000, 12000, 15000, 15000]
  );
  assert.equal(keepzPollDelay(-100), 1500);
  assert.equal(keepzPollDelay(undefined), 1500);
});

test("only backend payment status can confirm success, not a provider/return hint", () => {
  assert.equal(normalizeKeepzState({ provider_status: "SUCCESS" }), "unknown");
  assert.equal(normalizeKeepzState({ status: "success" }), "unknown");
  assert.equal(normalizeKeepzState({ payment_status: "paid" }), "paid");
  assert.equal(normalizeKeepzState({ state: "paid" }), "paid");
});

test("provider failure does not imply inventory restoration/order cancellation", () => {
  for (const provider_status of ["FAILED", "CANCELED", "EXPIRED"]) {
    assert.equal(
      normalizeKeepzState({
        state: "terminal",
        provider_status,
        payment_status: "unpaid",
        order_status: "failed",
      }),
      "failed"
    );
    assert.equal(isKeepzTerminal("failed"), false);
  }
  assert.equal(
    normalizeKeepzState({ order_status: "canceled", payment_status: "unpaid" }),
    "canceled"
  );
});

test("canonical pending, retry and special statuses remain distinct", () => {
  assert.equal(
    normalizeKeepzState({
      state: "review",
      payment_status: "paid",
      provider_status: "SUCCESS",
    }),
    "review"
  );
  assert.equal(
    normalizeKeepzState({ payment_status: "paid", order_status: "refunded" }),
    "review"
  );
  assert.equal(
    normalizeKeepzState({ payment_status: "paid", order_status: "canceled" }),
    "review"
  );
  for (const state of ["created", "pending", "processing", "active"])
    assert.equal(normalizeKeepzState({ state }), "pending");
  assert.equal(normalizeKeepzState({ state: "ready" }), "ready");
  for (const state of ["superseded", "refunded", "partially_refunded"])
    assert.equal(
      normalizeKeepzState({ state, payment_status: "paid" }),
      "review"
    );
  for (const state of ["unknown", "absent", "blocked", "", null])
    assert.equal(normalizeKeepzState({ state }), "unknown");
});

test("pending storage is strictly a nonsensitive recovery hint", () => {
  const local = storage();
  const saved = savePendingKeepz(local, {
    orderId: 901,
    moduleId: 5,
    ownerMode: "guest",
    token: "NEVER",
    guest_id: "NEVER",
    checkoutUrl: "NEVER",
    amount: 88,
  });
  assert.deepEqual(JSON.parse(local.getItem(KEEPZ_PENDING_KEY)), {
    savedAt: saved.savedAt,
    dismissed: false,
    orderId: "901",
    moduleId: "5",
    ownerMode: "guest",
    method: "keepz",
  });
  assert.equal(readPendingKeepz(local).orderId, "901");
  assert.throws(() => savePendingKeepz(local, { orderId: "//evil.example" }));
  local.setItem(KEEPZ_PENDING_KEY, "bad JSON");
  assert.equal(readPendingKeepz(local), null);
});

test("dismissal is scoped to one order and does not extend its age or rotate checkout keys", () => {
  const local = storage();
  const hint = savePendingKeepz(local, { orderId: 901 });
  local.setItem(KEEPZ_CHECKOUT_KEY, "unchanged");
  setKeepzDismissed(local, "902", true);
  assert.equal(readPendingKeepz(local).dismissed, false);
  setKeepzDismissed(local, "901", true);
  assert.equal(readPendingKeepz(local).dismissed, true);
  assert.equal(readPendingKeepz(local).savedAt, hint.savedAt);
  assert.equal(readPendingKeepz(local, hint.savedAt + KEEPZ_HINT_TTL_MS), null);
  assert.equal(local.getItem(KEEPZ_CHECKOUT_KEY), "unchanged");
});

test("idempotency key is stable for repeated checkout and cleared only with explicit completion", () => {
  const local = storage();
  const firstUUID = "aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa";
  const secondUUID = "bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb";
  const first = getCheckoutIdempotencyKey(local, "5:20:guest", () => firstUUID);
  assert.equal(
    getCheckoutIdempotencyKey(local, "5:20:guest", () => secondUUID),
    first
  );
  savePendingKeepz(local, { orderId: 901 });
  // X/back do not invoke this function; the hint and key survive UI close.
  assert.ok(local.getItem(KEEPZ_PENDING_KEY));
  assert.ok(local.getItem(KEEPZ_CHECKOUT_KEY));
  clearPendingKeepz(local);
  assert.equal(local.getItem(KEEPZ_PENDING_KEY), null);
  assert.equal(local.getItem(KEEPZ_CHECKOUT_KEY), null);
  assert.notEqual(
    getCheckoutIdempotencyKey(local, "5:20:guest", () => secondUUID),
    first
  );
});

test("provider destination allowlist rejects protocol, host, userinfo and separator tricks", () => {
  const allowed = ["https://app.keepz.me"];
  assert.equal(
    trustedKeepzCheckoutUrl("https://app.keepz.me/pay?id=fixture", allowed),
    "https://app.keepz.me/pay?id=fixture"
  );
  for (const invalid of [
    "javascript:alert(1)",
    "//app.keepz.me/pay",
    "http://app.keepz.me/pay",
    "https://app.keepz.me.evil.test/pay",
    "https://evil.app.keepz.me/pay",
    "https://app.keepz.me@evil.test/pay",
    "https://user@app.keepz.me/pay",
    "https://app.keepz.me:444/pay",
    "https://app.keepz.me\\@evil.test/pay",
    "https://app.keepz.me/pay#fake=success",
    " https://app.keepz.me/pay",
    "https://app.keepz.me/\n/pay",
  ]) {
    assert.equal(trustedKeepzCheckoutUrl(invalid, allowed), null, invalid);
  }
});

test("single-flight joins overlapping checks and resets after resolution/rejection", async () => {
  const run = createSingleFlight();
  let complete;
  let calls = 0;
  const one = run(() => {
    calls += 1;
    return new Promise((resolve) => {
      complete = resolve;
    });
  });
  const two = run(() => {
    calls += 1;
  });
  assert.equal(one, two);
  await Promise.resolve();
  complete("paid");
  assert.equal(await two, "paid");
  assert.equal(calls, 1);
  await assert.rejects(
    run(() => {
      throw new Error("offline");
    })
  );
  assert.equal(await run(() => "recovered"), "recovered");
});

test("cart badge sums quantities instead of counting SKU rows", () => {
  assert.equal(
    cartQuantity([
      { quantity: 2 },
      { quantity: "3" },
      { quantity: 0 },
      { quantity: -1 },
      { quantity: "bad" },
      null,
    ]),
    5
  );
  assert.equal(cartQuantity(undefined), 0);
  assert.equal(cartQuantity({ carts: [{ quantity: 7 }] }), 0);
  assert.equal(cartQuantity([{ quantity: 125 }]), 125);
});

test("global cart is reachable on product/store/profile, hidden on payment and unrelated modules", () => {
  for (const route of [
    "/home",
    "/search",
    "/product/[id]",
    "/store/[id]",
    "/profile",
    "/home/category/[slug]",
  ]) {
    assert.equal(cartActionAllowed(route, "shop"), true);
    assert.equal(cartActionAllowed(route, "ecommerce"), true);
  }
  for (const route of [
    "/checkout",
    "/payment-success",
    "/rental/cart",
    "/service/checkout/custom-service",
  ])
    assert.equal(cartActionAllowed(route, "shop"), false);
  for (const module of ["rental", "parcel", "ride-share", null])
    assert.equal(cartActionAllowed("/home", module), false);
});

function serviceFixture({
  authenticated = false,
  response = {},
  failure = null,
} = {}) {
  const requests = [];
  const exports = {};
  const api = Object.fromEntries(
    ["get", "post"].map((method) => [
      method,
      async (...args) => {
        requests.push({ method, args });
        if (failure) throw failure;
        return { data: response };
      },
    ])
  );
  const source = fs.readFileSync(
    new URL(
      "../src/api-manage/services/keepzPaymentService.js",
      import.meta.url
    ),
    "utf8"
  );
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  vm.runInNewContext(code, {
    exports,
    URL,
    window: { location: { origin: "https://mili.ge" } },
    require(name) {
      if (name.includes("MainApi")) return api;
      if (name.includes("getApiContent"))
        return { getApiContent: (value) => value?.content ?? value };
      if (name.includes("getToken"))
        return {
          getToken: () => (authenticated ? "fixture-bearer" : null),
          getGuestId: () => "fixture-guest",
        };
      if (name.includes("keepzPaymentState"))
        return {
          validOrderId: (value) => /^\d+$/.test(value),
          trustedKeepzCheckoutUrl,
        };
      throw new Error(`Unexpected fixture dependency ${name}`);
    },
  });
  return { service: exports.keepzPaymentService, requests };
}

test("guest intent sends HTTP-only proof transport, exact return route and module context", async () => {
  const { service, requests } = serviceFixture({
    response: {
      order_id: 901,
      checkout_url: "https://app.keepz.me/pay?fixture=1",
    },
  });
  const intent = await service.intent({ orderId: "901", moduleId: "5" });
  assert.equal(intent.checkoutUrl, "https://app.keepz.me/pay?fixture=1");
  const request = requests[0];
  assert.equal(request.method, "post");
  assert.equal(request.args[0], "/api/v1/customer/order-payment/901/intent");
  assert.equal(request.args[1].guest_id, "fixture-guest");
  assert.equal(
    request.args[1].return_url,
    "https://mili.ge/checkout?keepz_order=901"
  );
  assert.equal(request.args[2].withCredentials, true);
  assert.equal(request.args[2].headers["X-Mili-Checkout-Client"], "web");
  assert.equal(request.args[2].headers.moduleId, "5");
  assert.equal(request.args[2].timeout, 25000);
});

test("registered calls do not send guest identity and canonical 409 is retained", async () => {
  const { service, requests } = serviceFixture({
    authenticated: true,
    failure: {
      response: {
        status: 409,
        data: { state: "paid", payment_status: "paid", order_id: 901 },
      },
    },
  });
  const result = await service.action({ orderId: "901" }, "prepare-retry");
  assert.equal(result.state, "paid");
  assert.equal(Object.keys(requests[0].args[1]).length, 0);
  assert.equal(requests[0].args[2].withCredentials, true);
  await assert.rejects(service.action({ orderId: "901" }, "delete-order"));
});

test("wrong order or untrusted checkout origins fail closed", async () => {
  for (const response of [
    { order_id: 902, url: "https://app.keepz.me/pay" },
    { order_id: 901, url: "https://other.keepz.me/pay" },
  ]) {
    const { service } = serviceFixture({ response });
    await assert.rejects(
      service.intent({ orderId: "901" }),
      /untrusted_payment_link/
    );
  }
});


test("declined hosted return opens only for the matching verified unpaid order", () => {
  const hint = {orderId: "901", dismissed: false};
  const failed = {state: "ready", order_id: 901, payment_status: "unpaid", provider_status: "FAILED"};
  assert.equal(canReopenDeclinedKeepz("901", hint, failed), true);
  assert.equal(canReopenDeclinedKeepz("902", hint, failed), false);
  assert.equal(canReopenDeclinedKeepz("901", {...hint, dismissed: true}, failed), false);
  for (const state of ["unknown", "review", "processing", "canceled", "expired"]) {
    assert.equal(canReopenDeclinedKeepz("901", hint, {...failed, state}), false);
  }
  assert.equal(canReopenDeclinedKeepz("901", hint, {...failed, payment_status: "paid"}), false);
  assert.equal(canReopenDeclinedKeepz("901", hint, {...failed, provider_status: null}), false);
  const session = storage();
  assert.equal(claimKeepzReturnReopen(session, "901"), true);
  assert.equal(claimKeepzReturnReopen(session, "901"), false);
  assert.equal(claimKeepzReturnReopen(null, "901"), false);
});
