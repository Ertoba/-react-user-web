import {
  Box,
  Button,
  Divider,
  Grid,
  Skeleton,
  Stack,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import { data_limit } from "api-manage/ApiRoutes";
import CustomEmptyResult from "components/custom-empty-result";
import CustomPagination from "components/custom-pagination";
import nodata from "components/loyalty-points/assets/Search.svg";
import NewOrderCard from "components/my-orders/NewOrderCard";
import { CustomPaper } from "components/my-orders/order";
import { useTranslation } from "react-i18next";
import {
  CustomBoxFullWidth,
  CustomStackFullWidth,
} from "styled-components/CustomStyles.style";
import { miliUiTokens } from "theme/ui-tokens.mjs";
import { calendarDateKey, formatLocalizedDate } from "helper-functions/localeFormatters.mjs";

// ── Tab values ────────────────────────────────────────────────────────────────
const TAB_ALL = "all";
const TAB_RUNNING = "running";
const TAB_HISTORY = "previous";

// ── Shimmer ───────────────────────────────────────────────────────────────────
const Shimmer = () => {
  const theme = useTheme();
  const isSmall = useMediaQuery(theme.breakpoints.down("md"));
  return (
    <CustomBoxFullWidth>
      <Grid container spacing={3}>
        {[...Array(4)].map((_, i) => (
          <Grid item xs={12} key={i}>
            <CustomPaper>
              <Stack
                direction={{ xs: "column", md: "row" }}
                justifyContent="space-between"
              >
                <Stack
                  direction="row"
                  spacing={1.5}
                  alignItems="center"
                  width="100%"
                >
                  <Skeleton
                    variant="rectangular"
                    width={isSmall ? 100 : 90}
                    height={isSmall ? 100 : 72}
                  />
                  <Stack width="100%" spacing={0.5}>
                    <Skeleton variant="text" width="100%" sx={{ maxWidth: 200 }} height={20} />
                    <Skeleton variant="text" width="75%" sx={{ maxWidth: 130 }} height={20} />
                    <Skeleton variant="text" width="75%" sx={{ maxWidth: 130 }} height={20} />
                  </Stack>
                </Stack>
                {!isSmall && (
                  <Stack direction="row" spacing={1} alignItems="center">
                    <Skeleton variant="text" width="130px" height={40} />
                    <Skeleton variant="text" width="130px" height={60} />
                  </Stack>
                )}
              </Stack>
            </CustomPaper>
          </Grid>
        ))}
      </Grid>
    </CustomBoxFullWidth>
  );
};

// ── Main component ────────────────────────────────────────────────────────────

const ProfileOrdersList = ({
  configData,
  moduleId,
  ordersData,
  isLoadingOrder,
  onFilterTabChange,
  activeFilterTab,
  offset,
  setOffset,
}) => {
  const { t, i18n } = useTranslation();

  const allCount = ordersData?.total_size ?? 0;
  const displayOrders = ordersData?.orders || [];

  // Group orders by calendar day new feature
  const groupByDay = (orders) => {
    const groups = [];
    const map = new Map();
    (orders ?? []).forEach((order) => {
      const day = calendarDateKey(order?.created_at) || "Unknown";
      if (!map.has(day)) {
        map.set(day, []);
        groups.push({ day, orders: map.get(day) });
      }
      map.get(day).push(order);
    });
    return groups;
  };

  const formatDayLabel = (dayString) => {
    if (!dayString || dayString === "Unknown") return t("Order Date");
    const today = calendarDateKey(new Date());
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    if (dayString === today) return t("Today");
    if (dayString === calendarDateKey(yesterday)) return t("Yesterday");
    return formatLocalizedDate(dayString, i18n.resolvedLanguage ?? i18n.language, { month: "long" });
  };

  // Tab definitions — `text` and `count` are kept separate so the count can
  // render as a shimmer while the orders request is in flight (instead of a
  // misleading "(0)").
  const tabs = [
    {
      key: TAB_ALL,
      text: t("All"),
      count: ordersData?.all_count || allCount || 0,
    },
    {
      key: TAB_RUNNING,
      text: t("Running"),
      count: ordersData?.running_count || 0,
    },
    {
      key: TAB_HISTORY,
      text: t("History"),
      count: ordersData?.previous_count || 0,
    },
  ].map((tab) => ({
    ...tab,
    // Kept for consumers that read `label` (e.g. onFilterTabChange handlers).
    label: `${tab.text} (${tab.count})`,
  }));
  const countsLoading = isLoadingOrder && !ordersData;

  return (
    <Box
      sx={{
        p: {
          xs: "16px",
          md: "24px",
        },
        minWidth: 0,
        backgroundColor: { xs: "background.default", md: "background.paper" },
      }}
    >
      {/* ── Tab bar ── */}
      <Box
        sx={{
          position: "sticky",
          top: 0,
          // backgroundColor: "background.paper",
          backgroundColor: { xs: "background.default", md: "background.paper" },
          zIndex: 1,
        }}
      >
        <Stack direction="row" alignItems="stretch" gap={1} flexWrap="wrap" sx={{ minWidth: 0 }}>
          {tabs.map((tab) => {
            const isActive = activeFilterTab === tab.key;
            return (
              <Button
                key={tab.key}
                onClick={() => onFilterTabChange(tab)}
                aria-pressed={isActive}
                variant="text"
                sx={{
                  px: { xs: 1, md: 2 },
                  py: 1,
                  minHeight: miliUiTokens.control.mobile,
                  height: "auto",
                  minWidth: 0,
                  flex: { xs: "1 1 auto", md: "0 1 auto" },
                  maxWidth: "100%",
                  borderRadius: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                  userSelect: "none",
                  borderBottom: isActive
                    ? "2px solid"
                    : "2px solid transparent",
                  borderColor: isActive ? "primary.main" : "transparent",
                  transition: "border-color 0.15s ease",
                }}
              >
                <Typography
                  component="span"
                  sx={{
                    fontSize: miliUiTokens.fontSize.body,
                    fontWeight: isActive ? 700 : 400,
                    color: isActive ? "primary.main" : "neutral.500",
                    lineHeight: 1.5,
                    whiteSpace: "normal",
                    overflowWrap: "anywhere",
                    fontVariantNumeric: "tabular-nums",
                    display: "inline-flex",
                    flexWrap: "wrap",
                    justifyContent: "center",
                    alignItems: "center",
                    gap: "4px",
                  }}
                >
                  {tab.text}{" "}
                  {countsLoading ? (
                    <Skeleton
                      variant="text"
                      width={26}
                      sx={{ display: "inline-block" }}
                    />
                  ) : (
                    `(${tab.count})`
                  )}
                </Typography>
              </Button>
            );
          })}
        </Stack>
        {/* <Divider sx={{ borderColor: "divider" }} /> */}
      </Box>

      {/* ── Order list ── */}
      <CustomStackFullWidth spacing={3} sx={{ pt: "16px" }}>
        {isLoadingOrder ? (
          <Shimmer />
        ) : displayOrders.length === 0 ? (
          <CustomEmptyResult
            image={nodata}
            label="No Orders Found"
            width="128px"
            height="128px"
          />
        ) : (
          <Stack spacing={{ xs: "16px", md: "32px" }}>
            {groupByDay(displayOrders).map(({ day, orders: dayOrders }) => (
              <Stack key={day} spacing={2}>
                {/* Date divider */}
                <Stack direction="row" alignItems="center" gap="16px">
                  <Box
                    sx={{
                      flex: 1,
                      height: { xs: "2px", md: "1px" },
                      backgroundColor: {
                        xs: "background.paper",
                        md: "divider",
                      },
                    }}
                  />
                  <Typography
                    sx={{
                      fontSize: miliUiTokens.fontSize.body,
                      fontWeight: 700,
                      color: "neutral.500",
                      lineHeight: 1.5,
                      textAlign: "center",
                      overflowWrap: "anywhere",
                    }}
                  >
                    {formatDayLabel(day)}
                  </Typography>
                  <Box
                    sx={{
                      flex: 1,
                      height: { xs: "2px", md: "1px" },
                      backgroundColor: {
                        xs: "background.paper",
                        md: "divider",
                      },
                    }}
                  />
                </Stack>

                {/* Orders in this day */}
                <Stack
                  divider={
                    <Divider
                      sx={{
                        borderColor: {
                          xs: "neutral.200",
                          md: "background.secondary",
                        },
                      }}
                    />
                  }
                  spacing={0}
                >
                  {dayOrders.map((order) => (
                    <Box
                      key={order?.id}
                      sx={{
                        py: { xs: "10px", md: "16px" },
                        px: { xs: "12px", md: 0 },
                        backgroundColor: {
                          xs: "background.default",
                          md: "background.paper",
                        },
                        borderRadius: { xs: "12px", md: 0 },
                      }}
                    >
                      <NewOrderCard order={order} configData={configData} />
                    </Box>
                  ))}
                </Stack>
              </Stack>
            ))}
          </Stack>
        )}

        {ordersData?.total_size > data_limit && (
          <CustomPagination
            total_size={ordersData?.total_size}
            page_limit={data_limit}
            offset={offset}
            setOffset={setOffset}
          />
        )}
      </CustomStackFullWidth>
    </Box>
  );
};

export default ProfileOrdersList;
