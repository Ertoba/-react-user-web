import { Button, Stack, Typography } from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { resultDisplayState } from "helper-functions/resultDisplayState.mjs";

// Failed requests must never be presented as legitimate empty catalogues.
const ResultLoadBoundary = ({ isError, isLoading, onRetry, children }) => {
  const { t } = useTranslation();
  const [retrying, setRetrying] = useState(false);
  if (resultDisplayState({ isError, isLoading }) !== "error") return children;
  const retry = async () => {
    if (retrying || !onRetry) return;
    setRetrying(true);
    try {
      await onRetry();
    } catch {
      /* The query retains its error state. */
    } finally {
      setRetrying(false);
    }
  };
  return (
    <Stack
      role="alert"
      alignItems="center"
      gap={1.5}
      sx={{ p: 2, minWidth: 0 }}
    >
      <Typography textAlign="center">
        {t("Unable to load results. Please try again.")}
      </Typography>
      {onRetry && (
        <Button variant="outlined" onClick={retry} disabled={retrying}>
          {t(retrying ? "Loading" : "Retry")}
        </Button>
      )}
    </Stack>
  );
};

export default ResultLoadBoundary;
