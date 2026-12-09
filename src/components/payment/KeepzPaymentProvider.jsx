import { createContext, useContext } from "react";
import { Box, Button } from "@mui/material";
import { useTranslation } from "react-i18next";
import useKeepzPayment from "hooks/useKeepzPayment";
import KeepzPaymentBottomSheet from "./KeepzPaymentBottomSheet";

const KeepzContext = createContext(null);
export const useKeepzPaymentContext = () => useContext(KeepzContext);

export default function KeepzPaymentProvider({ children }) {
  const payment = useKeepzPayment();
  const { t } = useTranslation();
  return (
    <KeepzContext.Provider value={payment}>
      {children}
      {payment.hasPending && !payment.openingOrder && (
        <Box
          sx={{
            position: "fixed",
            insetInlineEnd: 12,
            bottom: "calc(80px + env(safe-area-inset-bottom))",
            maxWidth: "calc(100vw - 24px)",
            zIndex: (theme) => theme.zIndex.appBar + 1,
            visibility: payment.open ? "hidden" : "visible",
          }}
        >
          <Button
            variant="contained"
            onClick={payment.resume}
            sx={{ maxWidth: "100%", whiteSpace: "normal" }}
          >
            {t("Continue payment")} #{payment.hint.orderId}
          </Button>
        </Box>
      )}
      <KeepzPaymentBottomSheet
        payment={payment}
        key={payment.hint?.orderId || "none"}
      />
    </KeepzContext.Provider>
  );
}
