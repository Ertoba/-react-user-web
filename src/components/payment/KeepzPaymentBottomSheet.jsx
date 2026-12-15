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
import { canRetryKeepz } from "helper-functions/keepzPaymentState.mjs";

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

export default function KeepzPaymentBottomSheet({ payment }) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const mobile = useMediaQuery(theme.breakpoints.down("sm"));
  const [confirmCancel, setConfirmCancel] = useState(false);
  useEffect(() => {
    if (!payment.open) setConfirmCancel(false);
  }, [payment.open]);
  const paid = payment.state === "paid";
  const choices = payment.cardChoices;
  const ended = ["paid", "canceled", "expired", "review"].includes(
    payment.state
  );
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
      <Stack spacing={2} sx={{ mt: 1 }}>
        <Typography variant="body2">
          {t("Order")} #{payment.hint?.orderId}
        </Typography>
        {amount && (
          <Typography variant="h6" aria-label={t("Payment amount")}>
            {amount}
          </Typography>
        )}
        <Alert
          severity={paid ? "success" : payment.error ? "warning" : "info"}
          role="status"
          aria-live="polite"
        >
          {t(payment.error || (choices ? "Choose how to pay" : payment.state === "ready" && payment.details?.provider_error === "split_unavailable"
            ? "Online payment is unavailable for this store."
            : LABELS[payment.state] || LABELS.unknown))}
        </Alert>
        {payment.busy && (
          <Stack direction="row" spacing={1} alignItems="center">
            <CircularProgress size={20} />
            <Typography variant="body2">
              {t("Checking payment status")}
            </Typography>
          </Stack>
        )}
        {choices && !ended && (
          <Stack spacing={1}>
            {choices.cards.map((card) => (
              <Stack direction="row" spacing={1} key={card.id} alignItems="center">
                <Button variant="outlined" disabled={payment.busy}
                  sx={{ flex: 1, justifyContent: "flex-start" }}
                  onClick={() => payment.payFromCardChoices(card)}>
                  {t("Pay with saved card")} · {card.brand || ""} •••• {card.last_four}
                </Button>
                <Button color="error" disabled={payment.busy}
                  onClick={() => payment.forgetCard(card.id)}>
                  {t("Remove card")}
                </Button>
              </Stack>
            ))}
            <Button variant="contained" disabled={payment.busy} onClick={() => payment.payFromCardChoices()}>
              {t("Continue securely with Keepz")}
            </Button>
            <Button variant="outlined" disabled={payment.busy} onClick={() => payment.payFromCardChoices({ save: true })}>
              {t("Pay with a new card and save it")}
            </Button>
          </Stack>
        )}
        {!choices && !ended && (
          <>
            <Typography variant="body2">
              {t("Closing this window does not cancel your order.")}
            </Typography>
            {canRetryKeepz(payment.state, payment.details) ? (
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
                onClick={payment.continueHosted}
              >
                {t("Continue securely with Keepz")}
              </Button>
            )}
            <Button
              variant="outlined"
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
          </>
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
