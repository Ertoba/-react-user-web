// Browser state is a recovery hint, never an authority for payment or stock.
export const KEEPZ_PENDING_KEY = "mili.keepz.pending.v1";
export const KEEPZ_CHECKOUT_KEY = "mili.keepz.checkout.v1";
// Match the server's recoverable-order window. Expiry only retires a browser
// hint. It does not release inventory or rotate the checkout idempotency key.
export const KEEPZ_HINT_TTL_MS = 24 * 60 * 60 * 1000;
export const KEEPZ_EMBED_ENABLED = false;
export const keepzPollDelay = (attempt) =>
  Math.min(1500 * 2 ** Math.max(0, Math.min(4, Number(attempt) || 0)), 15000);

export const validOrderId = (value) => /^\d{1,20}$/.test(String(value ?? ""));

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

export const canRetryKeepz = (state, details) =>
  state === "ready" ||
  state === "failed" ||
  (state === "pending" &&
    details?.provider_error === "creation_interrupted" &&
    details?.provider_status === "initial");

// Only a server-confirmed failure on this exact hosted return may auto-reopen.
export function canReopenDeclinedKeepz(returnOrder, hint, payload = {}) {
  return typeof returnOrder === "string" &&
    validOrderId(returnOrder) && hint?.orderId === returnOrder &&
    !hint.dismissed && String(payload?.order_id ?? "") === returnOrder &&
    String(payload?.payment_status ?? "").toLowerCase() === "unpaid" &&
    String(payload?.provider_status ?? "").toLowerCase() === "failed" &&
    ["ready", "failed", "terminal"].includes(String(payload?.state ?? "").toLowerCase()) &&
    ["ready", "failed"].includes(normalizeKeepzState(payload));
}

// Fail closed without session storage to avoid redirect loops on reload.
export function claimKeepzReturnReopen(storage, orderId) {
  if (!storage || !validOrderId(orderId)) return false;
  const key = `mili.keepz.return-reopened.v1:${orderId}`;
  try {
    if (storage.getItem(key)) return false;
    storage.setItem(key, "1");
    return storage.getItem(key) === "1";
  } catch {
    return false;
  }
}

export const isKeepzTerminal = (state) =>
  ["paid", "canceled", "expired", "review"].includes(state);

export function readPendingKeepz(storage, now = Date.now()) {
  try {
    const value = JSON.parse(storage?.getItem(KEEPZ_PENDING_KEY) || "null");
    if (!validOrderId(value?.orderId) || value?.method !== "keepz") return null;
    if (!Number.isSafeInteger(value.savedAt) || value.savedAt > now ||
        now - value.savedAt >= KEEPZ_HINT_TTL_MS) {
      storage.removeItem(KEEPZ_PENDING_KEY);
      return null;
    }
    return {
      savedAt: value.savedAt,
      dismissed: value.dismissed === true,
      orderId: String(value.orderId),
      method: "keepz",
      moduleId: String(value.moduleId ?? ""),
      ownerMode: value.ownerMode === "user" ? "user" : "guest",
    };
  } catch {
    return null;
  }
}

export function savePendingKeepz(storage, value, now = Date.now()) {
  if (!validOrderId(value?.orderId)) throw new Error("Invalid order reference");
  const hint = {
    savedAt: now,
    dismissed: false,
    orderId: String(value.orderId),
    method: "keepz",
    moduleId: String(value.moduleId ?? ""),
    ownerMode: value.ownerMode === "user" ? "user" : "guest",
  };
  storage?.setItem(KEEPZ_PENDING_KEY, JSON.stringify(hint));
  return hint;
}

export function setKeepzDismissed(storage, orderId, dismissed) {
  const hint = readPendingKeepz(storage);
  if (!hint || hint.orderId !== orderId || hint.dismissed === dismissed) return;
  storage.setItem(KEEPZ_PENDING_KEY, JSON.stringify({ ...hint, dismissed }));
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
