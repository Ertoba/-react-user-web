import MainApi from "../MainApi";
import { getApiContent } from "../getApiContent";
import { getGuestId, getToken } from "helper-functions/getToken";
import {
  validOrderId,
  trustedKeepzCheckoutUrl,
} from "helper-functions/keepzPaymentState.mjs";

// Keep this exact-origin list in sync with the server-side validator. No iframe
// or proxy is used, even when the hosted page could happen to load in a frame.
export const KEEPZ_CHECKOUT_ORIGINS = ["https://app.keepz.me"];
const owner = () =>
  !getToken() && getGuestId() ? { guest_id: getGuestId() } : {};
const path = (orderId, action) => {
  if (!validOrderId(orderId)) throw new Error("Invalid order reference");
  return `/api/v1/customer/order-payment/${orderId}/${action}`;
};
const payload = (response) => getApiContent(response.data) ?? {};
const transport = (hint = {}, signal, timeout = 15000) => ({
  signal,
  timeout,
  withCredentials: true,
  headers: {
    "X-Mili-Checkout-Client": "web",
    ...(hint.moduleId ? { moduleId: hint.moduleId } : {}),
  },
});
const canonicalConflict = (error) => {
  const data = payload(error?.response ?? {});
  if (error?.response?.status === 409 && (data.state || data.payment_status))
    return data;
  throw error;
};

export const keepzPaymentService = {
  async status(hint, signal) {
    try {
      return payload(
        await MainApi.get(path(hint.orderId, "status"), {
          ...transport(hint, signal),
          params: owner(),
        })
      );
    } catch (error) {
      return canonicalConflict(error);
    }
  },
  async recover(signal) {
    if (!getToken() && !getGuestId()) return null;
    const data = payload(
      await MainApi.get("/api/v1/customer/order-payment/recoverable", {
        ...transport({}, signal),
        params: owner(),
      })
    );
    return data.recoverable && validOrderId(data.order_id) ? data : null;
  },
  async intent(hint, signal) {
    const returnUrl = new URL("/checkout", window.location.origin);
    returnUrl.searchParams.set("keepz_order", hint.orderId);
    const data = payload(
      await MainApi.post(
        path(hint.orderId, "intent"),
        { ...owner(), return_url: returnUrl.href },
        transport(hint, signal, 25000)
      )
    );
    const checkoutUrl = trustedKeepzCheckoutUrl(
      data.checkout_url ?? data.url,
      KEEPZ_CHECKOUT_ORIGINS
    );
    if (!checkoutUrl || String(data.order_id) !== hint.orderId)
      throw new Error("untrusted_payment_link");
    return { ...data, checkoutUrl };
  },
  async action(hint, action, signal) {
    if (!["prepare-retry", "cancel"].includes(action))
      throw new Error("Invalid payment action");
    try {
      return payload(
        await MainApi.post(
          path(hint.orderId, action),
          owner(),
          transport(hint, signal, 25000)
        )
      );
    } catch (error) {
      return canonicalConflict(error);
    }
  },
};
