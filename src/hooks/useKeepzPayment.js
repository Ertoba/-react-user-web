import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "react-query";
import { useRouter } from "next/router";
import { useSelector } from "react-redux";
import { getGuestId, getToken } from "helper-functions/getToken";
import { keepzPaymentService } from "api-manage/services/keepzPaymentService";
import {
  clearPendingKeepz,
  createSingleFlight,
  isKeepzTerminal,
  keepzPollDelay,
  normalizeKeepzState,
  canRetryKeepz,
  canReopenDeclinedKeepz,
  claimKeepzReturnReopen,
  readPendingKeepz,
  savePendingKeepz,
  setKeepzDismissed,
} from "helper-functions/keepzPaymentState.mjs";

export default function useKeepzPayment() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const publicUserId = useSelector(
    (value) => value.profileInfo?.profileInfo?.id ?? null
  );
  const selectedModuleId = useSelector(
    (value) => value.utilsData?.selectedModule?.id ?? null
  );
  const [hint, setHint] = useState(null);
  const [open, setOpen] = useState(false);
  const [openingOrder, setOpeningOrder] = useState(false);
  const [state, setState] = useState("unknown");
  const [details, setDetails] = useState(null);
  const [cardChoices, setCardChoices] = useState(null);
  const [verifiedStatus, setVerifiedStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const current = useRef(null);
  const startingOrder = useRef(null);
  const mounted = useRef(false);
  const controller = useRef(null);
  const singleFlight = useRef(createSingleFlight());
  const polls = useRef(0);
  const discovery = useRef(null);

  const refreshCart = useCallback(() => {
    // Never delete the browser cart at the redirect. Reconcile from the server
    // only once its payment/stock transition has been confirmed.
    [
      "cart-groups",
      "cart-itemss",
      "cart-discount-eligibility",
      "profile-info",
      "my-orders",
    ].forEach((key) => queryClient.invalidateQueries(key));
  }, [queryClient]);

  const acceptStatus = useCallback(
    (payload, orderHint) => {
      if (!mounted.current || current.current?.orderId !== orderHint.orderId)
        return;
      if (
        payload.order_id != null &&
        String(payload.order_id) !== orderHint.orderId
      ) {
        setError("Payment status is unavailable. Check again before retrying.");
        return;
      }
      const nextState = normalizeKeepzState(payload);
      setVerifiedStatus(payload);
      setState(nextState);
      setDetails((previous) => ({ ...previous, ...payload }));
      if (["paid", "canceled", "expired"].includes(nextState)) {
        try {
          clearPendingKeepz(window.localStorage);
        } catch {
          /* storage unavailable */
        }
        // Retain the displayed result, not an active recovery lock. A later
        // sign-in/focus can discover that owner's OTHER pending server order.
        current.current = null;
        refreshCart();
      }
    },
    [refreshCart]
  );

  const run = useCallback(
    (action) =>
      singleFlight.current(async () => {
        const target = current.current;
        if (!target) return null;
        const abort = new AbortController();
        controller.current = abort;
        if (mounted.current) {
          setBusy(true);
          setError("");
        }
        try {
          const result = await action(target, abort.signal);
          if (!mounted.current || current.current?.orderId !== target.orderId)
            return null;
          return result;
        } catch (failure) {
          if (mounted.current && !abort.signal.aborted && current.current === target) {
            const data = failure?.response?.data;
            if (failure?.response?.status === 422 &&
                String(data?.order_id) === target.orderId &&
                data?.state === "not_started" && data.reason === "split_unavailable") {
              setState("ready");
              setDetails({ provider_error: "split_unavailable" });
              return null;
            }
            const authFailure = [401, 403].includes(failure?.response?.status);
            setError(
              authFailure
                ? "Payment requires sign in again."
                : failure?.message === "untrusted_payment_link"
                ? "The payment link is not trusted."
                : "Payment status is unavailable. Check again before retrying."
            );
          }
          return null;
        } finally {
          if (mounted.current && controller.current === abort) setBusy(false);
          if (controller.current === abort) controller.current = null;
        }
      }),
    []
  );

  const refresh = useCallback(
    () =>
      run(async (target, signal) => {
        const payload = await keepzPaymentService.status(target, signal);
        acceptStatus(payload, target);
        return payload;
      }),
    [acceptStatus, run]
  );

  const openForOrder = useCallback(
    (orderId, moduleId) => {
      // Called only after a server-confirmed create response. URL query values
      // alone are never installed as pending orders.
      if (startingOrder.current) return Promise.resolve(null);
      let saved;
      try {
        saved = savePendingKeepz(window.localStorage, {
          orderId,
          moduleId,
          ownerMode: getToken() ? "user" : "guest",
        });
      } catch {
        saved = {
          orderId: String(orderId),
          moduleId: String(moduleId ?? ""),
          method: "keepz",
        };
      }
      current.current = saved;
      startingOrder.current = saved;
      setHint(saved);
      setDetails(null);
      setCardChoices(null);
      setVerifiedStatus(null);
      setState("unknown");
      setOpen(false);
      setOpeningOrder(true);
      polls.current = 0;
      let redirected = false;
      return run(async (target, signal) => {
        const accountToken = getToken();
        const choices = await keepzPaymentService.savedCards(target, signal).catch(() => null);
        if (signal.aborted || !mounted.current || current.current !== target || getToken() !== accountToken)
          return null;
        if (choices) {
          setCardChoices({ ...choices, orderId: target.orderId });
          setDetails({ amount: choices.amount, currency: choices.currency });
          return null;
        }
        const intent = await keepzPaymentService.intent(target, signal);
        if (signal.aborted || !mounted.current || current.current !== target)
          return null;
        setDetails(intent);
        const payload = await keepzPaymentService.status(target, signal);
        if (signal.aborted || !mounted.current || current.current !== target)
          return null;
        acceptStatus(payload, target);
        if (
          String(payload.order_id) === target.orderId &&
          normalizeKeepzState(payload) === "pending"
        ) {
          // The service has already validated the HTTPS origin and order ID.
          // Reuse this attempt, navigating the top-level tab without a sheet.
          window.location.assign(intent.checkoutUrl);
          redirected = true;
        }
        return intent;
      }).finally(() => {
        if (!mounted.current || startingOrder.current !== saved) return;
        startingOrder.current = null;
        setOpeningOrder(false);
        if (!redirected && (current.current === saved || current.current === null))
          setOpen(true);
      });
    },
    [acceptStatus, run]
  );

  const payFromCardChoices = useCallback((selection) => run(async (target, signal) => {
    if (!cardChoices || cardChoices.orderId !== target.orderId || !getToken()) return;
    const choice = selection?.id
      ? { saved_card_id: selection.id, expected_amount: cardChoices.amount, expected_currency: cardChoices.currency }
      : selection?.save ? { save_card: true } : undefined;
    setCardChoices(null);
    const intent = await keepzPaymentService.intent(target, signal, choice);
    if (signal.aborted || !mounted.current || current.current !== target) return;
    if (!intent.checkoutUrl) {
      acceptStatus(intent, target);
      return;
    }
    const status = await keepzPaymentService.status(target, signal);
    if (signal.aborted || !mounted.current || current.current !== target) return;
    setDetails(intent);
    acceptStatus(status, target);
    if (String(status.order_id) === target.orderId && normalizeKeepzState(status) === "pending") {
      window.location.assign(intent.checkoutUrl);
    }
  }), [acceptStatus, cardChoices, run]);

  const forgetCard = useCallback((id) => run(async (target, signal) => {
    await keepzPaymentService.forgetCard(id, signal);
    if (!signal.aborted && mounted.current && current.current === target) {
      setCardChoices(previous => previous && ({
        ...previous, cards: previous.cards.filter(card => card.id !== id),
      }));
    }
  }), [run]);

  const continueHosted = useCallback(
    () =>
      run(async (target, signal) => {
        // Recheck with the server before reusing or creating an attempt. The server
        // intent lock remains the authority across tabs/devices and late callbacks.
        const status = await keepzPaymentService.status(target, signal);
        acceptStatus(status, target);
        const canonical = normalizeKeepzState(status);
        if (signal.aborted || !mounted.current || current.current !== target ||
          isKeepzTerminal(canonical) || canRetryKeepz(canonical, status) || canonical !== "pending") return;
        const intent = await keepzPaymentService.intent(target, signal);
        if (signal.aborted || !mounted.current || current.current !== target) return;
        setDetails(intent);
        try {
          setKeepzDismissed(window.localStorage, target.orderId, false);
        } catch {
          /* storage unavailable */
        }
        window.location.assign(intent.checkoutUrl);
      }),
    [acceptStatus, run]
  );

  const retry = useCallback(
    () =>
      run(async (target, signal) => {
        const response = await keepzPaymentService.action(
          target,
          "prepare-retry",
          signal
        );
        acceptStatus(response, target);
        if (response?.state !== "ready" ||
            String(response?.order_id) !== target.orderId ||
            signal.aborted || !mounted.current || current.current !== target) return;
        const intent = await keepzPaymentService.intent(target, signal);
        if (signal.aborted || !mounted.current || current.current !== target) return;
        setDetails(intent);
        setState("pending");
        polls.current = 0;
        try {
          setKeepzDismissed(window.localStorage, target.orderId, false);
        } catch {
          /* storage unavailable */
        }
        window.location.replace(intent.checkoutUrl);
      }),
    [acceptStatus, run]
  );

  const cancel = useCallback(
    () =>
      run(async (target, signal) => {
        const response = await keepzPaymentService.action(
          target,
          "cancel",
          signal
        );
        acceptStatus(response, target);
        // A 200 alone is not proof of released inventory; use canonical state.
        return response;
      }),
    [acceptStatus, run]
  );

  const hide = useCallback(() => {
    // Abort only the browser request, never the server order/attempt. A delayed
    // intent response must not navigate away after the user has closed the UI.
    startingOrder.current = null;
    controller.current?.abort();
    setOpeningOrder(false);
    setCardChoices(null);
    setOpen(false);
  }, []);

  const close = useCallback(() => {
    if (current.current) {
      try {
        setKeepzDismissed(window.localStorage, current.current.orderId, true);
      } catch {
        /* storage unavailable */
      }
    }
    hide();
  }, [hide]);

  // Read-only discovery also runs after sign-in/focus when no browser hint
  // exists. It never prepares an attempt or creates a replacement order.
  const discover = useCallback(() => {
    if (current.current) return Promise.resolve(null);
    const token = getToken();
    const guestId = getGuestId();
    const previous = discovery.current;
    if (
      previous &&
      !previous.abort.signal.aborted &&
      previous.token === token &&
      previous.guestId === guestId
    )
      return previous.promise;
    previous?.abort.abort();
    const entry = {
      abort: new AbortController(),
      token,
      guestId,
      promise: null,
    };
    entry.promise = keepzPaymentService
      .recover(entry.abort.signal)
      .then((recovered) => {
        if (
          !mounted.current ||
          entry.abort.signal.aborted ||
          !recovered ||
          current.current ||
          getToken() !== token ||
          getGuestId() !== guestId
        )
          return null;
        let recoveredHint = {
          orderId: String(recovered.order_id),
          moduleId: String(recovered.module_id ?? ""),
          ownerMode: token ? "user" : "guest",
        };
        try {
          recoveredHint = savePendingKeepz(window.localStorage, recoveredHint);
        } catch {
          /* memory-only recovery */
        }
        current.current = recoveredHint;
        setHint(recoveredHint);
        setState("unknown");
        setDetails(null);
        setCardChoices(null);
        setVerifiedStatus(null);
        polls.current = 0;
        refresh();
        return recoveredHint;
      })
      .catch(() => null)
      .finally(() => {
        if (discovery.current === entry) discovery.current = null;
      });
    discovery.current = entry;
    return entry.promise;
  }, [refresh]);

  useEffect(() => {
    setCardChoices(null);
  }, [publicUserId]);

  useEffect(() => {
    mounted.current = true;
    let saved;
    try {
      saved = readPendingKeepz(window.localStorage);
    } catch {
      saved = null;
    }
    if (saved) {
      current.current = saved;
      setHint(saved);
      refresh();
    } else discover();
    return () => {
      mounted.current = false;
      controller.current?.abort();
      discovery.current?.abort.abort();
      singleFlight.current = createSingleFlight();
    };
  }, [refresh, discover]);

  useEffect(() => {
    if (mounted.current && !current.current) discover();
  }, [publicUserId, selectedModuleId, discover]);

  useEffect(() => {
    const reconcile = () => {
      if (document.visibilityState === "hidden") return;
      if (!current.current) {
        discover();
        return;
      }
      polls.current = 0;
      refresh();
    };
    const storage = (event) => {
      if (["token", "guest_id", "module"].includes(event.key)) {
        if (event.key === "token") setCardChoices(null);
        reconcile();
        return;
      }
      if (event.key !== "mili.keepz.pending.v1") return;
      const saved = readPendingKeepz(window.localStorage);
      if (saved) {
        if (saved.orderId !== current.current?.orderId) setCardChoices(null);
        current.current = saved;
        setHint(saved);
        reconcile();
      }
      // Another tab clearing its hint is not proof of payment. This tab still
      // resolves the existing order through its own authenticated status call.
      else reconcile();
    };
    const closeOnly = hide;
    window.addEventListener("focus", reconcile);
    window.addEventListener("online", reconcile);
    document.addEventListener("visibilitychange", reconcile);
    window.addEventListener("storage", storage);
    window.addEventListener("popstate", closeOnly);
    router.events.on("routeChangeStart", closeOnly);
    return () => {
      window.removeEventListener("focus", reconcile);
      window.removeEventListener("online", reconcile);
      document.removeEventListener("visibilitychange", reconcile);
      window.removeEventListener("storage", storage);
      window.removeEventListener("popstate", closeOnly);
      router.events.off("routeChangeStart", closeOnly);
    };
  }, [refresh, router.events, hide, discover]);

  // Background recovery only enables the Continue button. A matching
  // hosted return can open the sheet unless the customer already closed it.
  useEffect(() => {
    if (
      router.pathname === "/checkout" &&
      typeof router.query.keepz_order === "string" &&
      !startingOrder.current &&
      !current.current?.dismissed &&
      router.query.keepz_order === current.current?.orderId
    ) {
      setOpen(true);
      refresh();
    }
  }, [router.pathname, router.query.keepz_order, hint?.orderId, refresh]);

  useEffect(() => {
    const orderId = router.query.keepz_order;
    if (router.pathname !== "/checkout" || !open || busy || error ||
        !canReopenDeclinedKeepz(orderId, current.current, verifiedStatus)) return;
    // The provider may return here again after another decline. Only the first
    // verified return per order in this browser tab is reopened automatically.
    try {
      if (claimKeepzReturnReopen(window.sessionStorage, orderId)) retry();
    } catch {
      /* Leave the one-click retry available when browser storage is blocked. */
    }
  }, [router.pathname, router.query.keepz_order, open, busy, error, verifiedStatus, retry]);

  useEffect(() => {
    if (!hint || !open || cardChoices || isKeepzTerminal(state) || state === "failed") return;
    let disposed = false;
    let timer;
    const tick = async () => {
      if (disposed || polls.current >= 12) return;
      if (document.visibilityState !== "hidden" && navigator.onLine !== false) {
        polls.current += 1;
        await refresh();
      }
      if (!disposed && polls.current < 12)
        timer = window.setTimeout(tick, keepzPollDelay(polls.current));
    };
    timer = window.setTimeout(tick, keepzPollDelay(polls.current));
    return () => {
      disposed = true;
      window.clearTimeout(timer);
    };
  }, [hint, open, cardChoices, state, refresh]);

  return {
    hint,
    open,
    openingOrder,
    state,
    details,
    cardChoices,
    payFromCardChoices,
    forgetCard,
    busy,
    error,
    refresh,
    discover,
    openForOrder,
    continueHosted,
    retry,
    cancel,
    close,
    resume: () => {
      if (startingOrder.current) return;
      setOpen(true);
      polls.current = 0;
      refresh();
    },
    hasPending: Boolean(
      hint && !["paid", "canceled", "expired"].includes(state)
    ),
  };
}
