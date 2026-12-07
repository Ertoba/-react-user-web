// Browser state is a recovery hint, never an authority for payment or stock.
export const KEEPZ_PENDING_KEY = "mili.keepz.pending.v1";
export const KEEPZ_CHECKOUT_KEY = "mili.keepz.checkout.v1";
export const keepzPollDelay = (attempt) =>
  Math.min(1500 * 2 ** Math.max(0, Math.min(4, Number(attempt) || 0)), 15000);

export const validOrderId = (value) => /^\d{1,20}$/.test(String(value ?? ""));

// Older payment returns append a second "?" before the flag. The order
// reference only triggers an authenticated status check.
export const getKeepzReturnOrderId = (value) =>
  /^(\d{1,20})(?:\?flag=(?:success|fail|cancel))?$/.exec(
    typeof value === "string" ? value : ""
  )?.[1] ?? null;

export function normalizeKeepzState(payload = {}) {
  const state = String(payload.state ?? "").toLowerCase();
  const payment = String(payload.payment_status ?? "").toLowerCase();
  const order = String(payload.order_status ?? "").toLowerCase();
  const provider = String(
    payload.provider_status ?? payload.status ?? ""
  ).toLowerCase();
  // These states require special handling, not another attempt or fulfillment.
  if (state === "review") return "review";
  if (
    [state, payment, provider, order].some((s) => /refund|superseded/.test(s))
  )
    return "review";
  if (
    (payment === "paid" || state === "paid") &&
    ["canceled", "cancelled"].includes(order)
  )
    return "review";
  if (payment === "paid" || state === "paid") return "paid";
  if ([state, order].some((s) => ["canceled", "cancelled"].includes(s)))
    return "canceled";
  if (state === "expired") return "expired";
  if (state === "ready") return "ready";
  // A terminal provider failure is not proof the order reservation is released.
  if (
    state === "terminal" ||
    ["failed", "canceled", "cancelled", "expired"].includes(provider)
  )
    return "failed";
  if (["created", "pending", "processing", "active"].includes(state))
    return "pending";
  return "unknown";
}

export const isKeepzTerminal = (state) =>
  ["paid", "canceled", "expired", "review"].includes(state);

export function readPendingKeepz(storage) {
  try {
    const value = JSON.parse(storage?.getItem(KEEPZ_PENDING_KEY) || "null");
    if (!validOrderId(value?.orderId) || value?.method !== "keepz") return null;
    return {
      orderId: String(value.orderId),
      method: "keepz",
      moduleId: String(value.moduleId ?? ""),
      ownerMode: value.ownerMode === "user" ? "user" : "guest",
    };
  } catch {
    return null;
  }
}

export function savePendingKeepz(storage, value) {
  if (!validOrderId(value?.orderId)) throw new Error("Invalid order reference");
  const hint = {
    orderId: String(value.orderId),
    method: "keepz",
    moduleId: String(value.moduleId ?? ""),
    ownerMode: value.ownerMode === "user" ? "user" : "guest",
  };
  storage?.setItem(KEEPZ_PENDING_KEY, JSON.stringify(hint));
  return hint;
}

export function clearPendingKeepz(storage) {
  storage?.removeItem(KEEPZ_PENDING_KEY);
  storage?.removeItem(KEEPZ_CHECKOUT_KEY);
}

// Scope by checkout/store, not arbitrary product data; no address/phone/token is
// persisted. Server body matching is responsible for rejecting changed retries.
export function getCheckoutIdempotencyKey(storage, scope, randomUUID) {
  try {
    const saved = JSON.parse(storage?.getItem(KEEPZ_CHECKOUT_KEY) || "null");
    if (saved?.scope === scope && /^mili-web-[a-f0-9-]{36}$/i.test(saved.key))
      return saved.key;
  } catch {
    /* unusable browser hint */
  }
  const key = `mili-web-${randomUUID()}`;
  storage?.setItem(KEEPZ_CHECKOUT_KEY, JSON.stringify({ key, scope }));
  return key;
}

// Exact official hosted origins only. The backend independently validates the
// provider response; no wildcard suffix, protocol-relative URL or userinfo.
export function trustedKeepzCheckoutUrl(value, allowedOrigins) {
  if (
    typeof value !== "string" ||
    !value.startsWith("https://") ||
    /[\\\u0000-\u0020]/.test(value)
  )
    return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.hash)
      return null;
    if (!allowedOrigins.includes(url.origin)) return null;
    return url.href;
  } catch {
    return null;
  }
}

export function createSingleFlight() {
  let pending = null;
  return (action) => {
    if (pending) return pending;
    pending = Promise.resolve()
      .then(action)
      .finally(() => {
        pending = null;
      });
    return pending;
  };
}
