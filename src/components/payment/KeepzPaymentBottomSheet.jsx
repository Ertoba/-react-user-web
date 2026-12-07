import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Drawer,
  IconButton,
  Stack,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useRouter } from "next/router";
import { getToken } from "helper-functions/getToken";
import { getKeepzReturnOrderId } from "helper-functions/keepzPaymentState.mjs";

const LABELS = {
  unknown: "Payment status is unavailable. Check again before retrying.",
  pending: "Payment pending",
  ready: "Payment was not completed",
  failed: "Payment was not completed",
  paid: "Payment confirmed",
  canceled: "Payment canceled",
  expired: "Payment expired",
  review: "Payment changed or refunded. Check your order.",
};

function KeepzCheckoutFrame({ url, orderId, onReturn }) {
  const { t } = useTranslation();
  const [loaded, setLoaded] = useState(false);

  const handleLoad = (event) => {
    setLoaded(true);
    try {
      const location = event.currentTarget.contentWindow?.location;
      if (
        location?.origin === window.location.origin &&
        location.pathname === "/checkout" &&
        getKeepzReturnOrderId(
          new URLSearchParams(location.search).get("keepz_order")
        ) === orderId
      ) {
        onReturn();
      }
    } catch {
      // The hosted document is cross-origin until it returns to MILI.
    }
  };

  return (
    <Box
      aria-busy={!loaded}
      sx={{
        position: "relative",
        height: "min(68dvh, 680px)",
        overflow: "hidden",
        borderRadius: 2,
        backgroundColor: "background.paper",
      }}
    >
      <Box
        component="iframe"
        title={`${t("Payment")} · Keepz`}
        src={url}
        sandbox="allow-forms allow-scripts allow-same-origin"
        allow="payment"
        onLoad={handleLoad}
        sx={{
          display: "block",
          width: "100%",
          height: "100%",
          border: 0,
          opacity: loaded ? 1 : 0,
          transition: "opacity 180ms ease-out",
          "@media (prefers-reduced-motion: reduce)": { transition: "none" },
        }}
      />
      {!loaded && (
        <Box
          sx={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", pointerEvents: "none" }}
        >
          <CircularProgress size={26} aria-label={t("Loading...")} />
        </Box>
      )}
    </Box>
  );
}

export default function KeepzPaymentBottomSheet({ payment }) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const mobile = useMediaQuery(theme.breakpoints.down("sm"));
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [confirmCancel, setConfirmCancel] = useState(false);
  useEffect(() => {
    if (!payment.open) setConfirmCancel(false);
  }, [payment.open]);
  const paid = payment.state === "paid";
  const ended = ["paid", "canceled", "expired", "review"].includes(
    payment.state
  );
  const frameUrl = payment.frameUrl;
  let amount = null;
  if (
    payment.details?.amount != null &&
    Number.isFinite(Number(payment.details.amount)) &&
    payment.details.currency
  ) {
    try {
      amount = new Intl.NumberFormat(i18n.language || "ka", {
        style: "currency",
        currency: payment.details.currency,
      }).format(Number(payment.details.amount));
    } catch {
      /* no guessed amount/currency */
    }
  }
  const body = (
    <Box
      role={mobile ? "dialog" : undefined}
      aria-modal={mobile ? "true" : undefined}
      aria-labelledby="keepz-payment-title"
      sx={{
        p: { xs: 2, sm: 3 },
        pb: "max(24px, env(safe-area-inset-bottom))",
        overflowY: "auto",
        maxHeight: "90dvh",
        minWidth: 0,
      }}
    >
      <Stack
        direction="row"
        alignItems="center"
        justifyContent="space-between"
        spacing={1}
      >
        <Typography
          id="keepz-payment-title"
          variant="h6"
          sx={{ minWidth: 0, overflowWrap: "anywhere" }}
        >
          Keepz
        </Typography>
        <IconButton
          autoFocus
          aria-label={t("Close payment window")}
          onClick={payment.close}
          sx={{ minWidth: 44, minHeight: 44 }}
        >
          <CloseIcon />
        </IconButton>
      </Stack>
      <Stack spacing={frameUrl ? 1 : 2} sx={{ mt: 1 }}>
        {frameUrl ? (
          <KeepzCheckoutFrame
            key={frameUrl}
            url={frameUrl}
            orderId={payment.hint?.orderId}
            onReturn={payment.finishPaymentFrame}
          />
        ) : (
          <>
            <Typography variant="body2">
              {t("Order")} #{payment.hint?.orderId}
            </Typography>
            {amount && (
              <Typography variant="h6" aria-label={t("Payment amount")}>
                {amount}
              </Typography>
            )}
          </>
        )}
        {(!frameUrl || payment.error) && (
          <Alert
            severity={paid ? "success" : payment.error ? "warning" : "info"}
            role="status"
            aria-live="polite"
          >
            {t(payment.error || LABELS[payment.state] || LABELS.unknown)}
          </Alert>
        )}
        {payment.busy && !frameUrl && (
          <Stack direction="row" spacing={1} alignItems="center">
            <CircularProgress size={20} />
            <Typography variant="body2">
              {t("Checking payment status")}
            </Typography>
          </Stack>
        )}
        {!ended && !frameUrl && (
          <>
            <Typography variant="body2">
              {t("Closing this window does not cancel your order.")}
            </Typography>
            {["ready", "failed"].includes(payment.state) ? (
              <Button
                variant="contained"
                disabled={payment.busy}
                onClick={payment.retry}
              >
                {t("Retry payment")}
              </Button>
            ) : (
              <Button
                variant="contained"
                disabled={
                  payment.busy ||
                  Boolean(payment.error) ||
                  payment.state !== "pending"
                }
                onClick={payment.openPaymentFrame}
              >
                {t("Continue securely with Keepz")}
              </Button>
            )}
          </>
        )}
        {!ended && (
          <Stack
            direction={frameUrl ? "row" : "column"}
            justifyContent={frameUrl ? "space-between" : undefined}
            flexWrap={frameUrl ? "wrap" : undefined}
            gap={frameUrl ? 0.5 : 2}
          >
            <Button
              variant={frameUrl ? "text" : "outlined"}
              disabled={payment.busy}
              onClick={payment.refresh}
            >
              {t("Check payment status")}
            </Button>
            <Button
              color="error"
              disabled={payment.busy}
              onClick={() => setConfirmCancel(true)}
            >
              {t("Cancel unpaid order")}
            </Button>
          </Stack>
        )}
        {payment.state === "review" && (
          <Button
            variant="outlined"
            onClick={() => {
              payment.close();
              router.push(
                getToken()
                  ? {
                      pathname: "/profile",
                      query: {
                        page: "my-orders",
                        orderId: payment.hint?.orderId,
                      },
                    }
                  : "/track-order"
              );
            }}
          >
            {t("View Order Details")}
          </Button>
        )}
      </Stack>
    </Box>
  );
  return (
    <>
      {mobile ? (
        <Drawer
          anchor="bottom"
          open={payment.open}
          onClose={payment.close}
          transitionDuration={reducedMotion ? 0 : { enter: 330, exit: 220 }}
          SlideProps={{
            easing: {
              enter: "cubic-bezier(0.22, 1, 0.36, 1)",
              exit: "cubic-bezier(0.4, 0, 1, 1)",
            },
          }}
          PaperProps={{
            sx: {
              borderRadius: "16px 16px 0 0",
              maxHeight: "90dvh",
              width: "100%",
            },
          }}
        >
          {body}
        </Drawer>
      ) : (
        <Dialog
          open={payment.open}
          onClose={payment.close}
          aria-labelledby="keepz-payment-title"
          maxWidth="sm"
          fullWidth
          transitionDuration={reducedMotion ? 0 : { enter: 240, exit: 180 }}
        >
          {body}
        </Dialog>
      )}
      <Dialog
        open={confirmCancel && payment.open}
        onClose={() => setConfirmCancel(false)}
        aria-labelledby="keepz-cancel-title"
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle id="keepz-cancel-title">
          {t("Cancel this unpaid order?")}
        </DialogTitle>
        <DialogContent>
          {t(
            "Canceling checks the payment first. Stock is released only after confirmation."
          )}
        </DialogContent>
        <DialogActions sx={{ flexWrap: "wrap", gap: 1 }}>
          <Button
            autoFocus
            disabled={payment.busy}
            onClick={() => setConfirmCancel(false)}
          >
            {t("Keep order")}
          </Button>
          <Button
            color="error"
            disabled={payment.busy}
            onClick={async () => {
              await payment.cancel();
              setConfirmCancel(false);
            }}
          >
            {t("Confirm cancellation")}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
