import { styled } from "@mui/material/styles";
import { alpha, Button, Card, Typography, useTheme } from "@mui/material";
import { Stack } from "@mui/system";
import { getAmountWithSign } from "helper-functions/CardHelpers";
import { useTranslation } from "react-i18next";
import CustomImageContainer from "../CustomImageContainer";
import amountDiscount from "./assets/amountDiscount.png";
import freeDelivery from "./assets/freeDelivery.png";
import couponImagePercentage from "./assets/couponPer.png";
import CouponButtonComponent from "./CouponButtonComponent";
import { miliUiTokens } from "theme/ui-tokens.mjs";
import { formatLocalizedDate } from "helper-functions/localeFormatters.mjs";

export const CouponButtonStyle = styled(Button)(({ theme }) => ({
  width: "auto",
  minWidth: 0,
  maxWidth: "100%",
  minHeight: miliUiTokens.control.mobile,
  border: "1px  dotted",
  borderColor: theme.palette.primary.main,
  borderRadius: "5px",
  textAlign: "center",
  backgroundColor: alpha(theme.palette.primary.main, 0.2),
  padding: theme.spacing(1, 1.5),
  fontSize: miliUiTokens.fontSize.body,
  whiteSpace: "normal",
  overflowWrap: "anywhere",
  lineHeight: 1.5,
}));

const Coupon = (props) => {
  const { coupon, setCopy, copy } = props;

  const { t, i18n } = useTranslation();
  const theme = useTheme();

  const couponType = (coupon) => {
    if (coupon?.coupon_type === "store_wise") {
      return (
        <>
          {t("On")} {coupon?.data}
        </>
      );
    }
    if (coupon?.coupon_type === "zone_wise") {
      return (
        <>
          {t("Only for some specific zones")}{" "}
          {coupon?.store && `(${coupon?.store?.name})`}
        </>
      );
    }
    if (coupon?.coupon_type === "free_delivery") {
      return (
        <>
          {t("Free delivery")} {coupon?.store && `(${coupon?.store?.name})`}
        </>
      );
    }
    if (coupon?.coupon_type === "first_order") {
      return (
        <>
          {t("Only for First Order")}{" "}
          {coupon?.store && `(${coupon?.store?.name})`}
        </>
      );
    }
    if (coupon?.coupon_type === "default") {
      // "default" is an internal scope, not a customer-facing coupon type.
      return coupon?.store?.name ?? null;
    }
    return coupon?.store?.name ?? null;
  };

  const formatValidityDate = (value) =>
    formatLocalizedDate(value, i18n.resolvedLanguage ?? i18n.language);
  const startsOn = formatValidityDate(coupon?.start_date);
  const endsOn = formatValidityDate(coupon?.end_date);
  const imageHandler = () => {
    if (coupon?.coupon_type === "free_delivery") {
      return (
        <CustomImageContainer
          src={freeDelivery.src}
          width="30px"
          height="30px"
        />
      );
    } else {
      if (coupon?.discount_type === "percent") {
        return (
          <CustomImageContainer
            src={couponImagePercentage.src}
            width="30px"
            height="30px"
          />
        );
      } else {
        return (
          <CustomImageContainer
            src={amountDiscount.src}
            width="30px"
            height="30px"
          />
        );
      }
    }
  };

  return (
    <Card
      elevation={9}
      sx={{
        p: { xs: 1.5, md: 2 },
        minWidth: 0,
        width: "100%",
        boxShadow: `0px 2px 10px -3px ${alpha(theme.palette.primary.main, 0.1)}`,
        backgroundColor: theme.palette.neutral[100],
        backdropFilter: "blur(5px)",
      }}
    >
      <Stack alignItems="stretch" direction={{ xs: "column", sm: "row" }} spacing={1.5}>
        <Stack alignItems="center" justifyContent="center" spacing={0.5}
          sx={{ minWidth: 0, flex: "1 1 0", textAlign: "center" }}>
          {imageHandler()}
          <Typography
            fontWeight="bold"
            fontSize={{ xs: miliUiTokens.fontSize.price, md: miliUiTokens.fontSize.priceDesktop }}
            sx={{ lineHeight: 1.4, overflowWrap: "anywhere" }}
          >
            {coupon?.coupon_type === "free_delivery"
              ? t("Free Delivery")
              : coupon?.discount_type === "percent"
              ? `${coupon?.discount}%`
              : getAmountWithSign(coupon?.discount)}
          </Typography>
          {coupon?.coupon_type !== "free_delivery" && (
            <Typography variant="body2">{t("Off")}</Typography>
          )}
          <Typography variant="body2" color={theme.palette.neutral[500]}
            sx={{ overflowWrap: "anywhere" }}>
            {couponType(coupon)}
          </Typography>
        </Stack>
        <Stack
          spacing={1}
          justifyContent="center"
          alignItems="center"
          sx={{
            minWidth: 0,
            flex: "1 1 0",
            textAlign: "center",
            pt: { xs: 1.5, sm: 0 },
            pl: { xs: 0, sm: 1.5 },
            borderTop: { xs: "1px dashed", sm: "none" },
            borderLeft: { xs: "none", sm: "1px dashed" },
            borderColor: "divider",
          }}
        >
          <CouponButtonComponent
            couponTitle={coupon?.title}
            value={coupon?.code}
            setCopy={setCopy}
            copy={copy}
          />
          {(startsOn || endsOn) && (
            <Typography variant="caption" sx={{ overflowWrap: "anywhere" }}>
              {startsOn}{startsOn && endsOn ? ` ${t("to")} ` : ""}{endsOn}
            </Typography>
          )}
          {Number(coupon?.min_purchase) > 0 && (
            <Typography variant="caption" sx={{ overflowWrap: "anywhere" }}>
              {t("Minimum Order")}: {getAmountWithSign(coupon.min_purchase)}
            </Typography>
          )}
          {Number(coupon?.max_discount) > 0 && coupon?.discount_type === "percent" && (
            <Typography variant="caption" sx={{ overflowWrap: "anywhere" }}>
              {t("Max Discount")}: {getAmountWithSign(coupon.max_discount)}
            </Typography>
          )}
        </Stack>
      </Stack>
    </Card>
  );
};

Coupon.propTypes = {};

export default Coupon;
