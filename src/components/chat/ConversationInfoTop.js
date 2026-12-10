import React from "react";
import { Avatar, IconButton, Stack, Typography } from "@mui/material";
import { ChatUserTop } from "./Chat.style";
import ArrowBackIosNewIcon from "@mui/icons-material/ArrowBackIosNew";
import ArrowForwardIosIcon from "@mui/icons-material/ArrowForwardIos";
import SupportAgentOutlinedIcon from "@mui/icons-material/SupportAgentOutlined";
import { useTranslation } from "react-i18next";

const ConversationInfoTop = ({
  receiver,
  mdUp,
  handleToggleSidebar,
  ChatImageUrl,
  userImage,
  theme,
  deliveryman_name,
  deliveryUrl,
  receiverType,
  adminUser,
}) => {
  const { t } = useTranslation();
  const isSupport = receiverType === "admin";
  const language_direction =
    typeof window !== "undefined"
      ? window.localStorage.getItem("direction")
      : "ltr";
  const displayName = (person) =>
    [person?.f_name, person?.l_name].filter(Boolean).join(" ");
  return (
    <Stack>
      {!mdUp && (
        <ChatUserTop direction="row">
          {!mdUp &&
            (language_direction === "rtl" ? (
              <IconButton onClick={handleToggleSidebar}>
                <ArrowForwardIosIcon
                  sx={{
                    width: "16px",
                    height: "15px",
                    color: (theme) => theme.palette.neutral[1000],
                  }}
                />
              </IconButton>
            ) : (
              <IconButton onClick={handleToggleSidebar}>
                <ArrowBackIosNewIcon
                  fontSize="small"
                  sx={{
                    width: "16px",
                    height: "15px",
                    color: (theme) => theme.palette.neutral[1000],
                  }}
                />
              </IconButton>
            ))}
          <Stack width="100%">
            <Typography fontSize="16px" fontWeight="700" textAlign="center">
              {t("Messages")}
            </Typography>
          </Stack>
        </ChatUserTop>
      )}

      <Stack
        direction="row"
        spacing={1}
        justifyContent="flex-start"
        alignItems="center"
      >
        {isSupport ? (
          <Avatar
            aria-hidden="true"
            sx={{
              width: 50,
              height: 50,
              flexShrink: 0,
              bgcolor: "primary.main",
              color: "primary.contrastText",
            }}
          >
            <SupportAgentOutlinedIcon fontSize="small" />
          </Avatar>
        ) : (
          <IconButton>
            <Avatar src={userImage} sx={{ width: 50, height: 50 }} />
          </IconButton>
        )}
        <Stack justifyContent="flex-start" alignItems="start">
          {isSupport ? (
            <Stack>
              <Typography
                textAlign="left"
                color={theme.palette.neutral[1000]}
                fontSize="16px"
                fontWeight="600"
              >
                {adminUser}
              </Typography>
              <Typography>{t("ai_chat_ui_support")}</Typography>
            </Stack>
          ) : (
            <>
              {deliveryman_name ? (
                <Typography
                  textAlign="left"
                  color={theme.palette.neutral[1000]}
                  fontSize="16px"
                  fontWeight="600"
                >
                  {deliveryman_name}
                </Typography>
              ) : (
                <Typography
                  textAlign="left"
                  color={theme.palette.neutral[1000]}
                  fontSize="16px"
                  fontWeight="600"
                >
                  {receiver?.sender_type === "customer"
                    ? displayName(receiver?.receiver) || " "
                    : displayName(receiver?.sender) || " "}
                </Typography>
              )}
            </>
          )}

          {/*<Typography*/}
          {/*  fontSize="12px"*/}
          {/*  color={theme.palette.neutral[400]}*/}
          {/*  textTransform="capitalize"*/}
          {/*  textAlign="left"*/}
          {/*>*/}
          {/*  Online - Last seen, 2.02pm*/}
          {/*</Typography>*/}
        </Stack>
        {/*<Avatar />*/}
      </Stack>
    </Stack>
  );
};

ConversationInfoTop.propTypes = {};

export default ConversationInfoTop;
