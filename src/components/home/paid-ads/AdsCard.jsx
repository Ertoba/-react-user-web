import ArrowForwardSharpIcon from "@mui/icons-material/ArrowForwardSharp";
import { handleStoreRedirect } from "helper-functions/handleStoreRedirect";

import FavoriteBorderOutlinedIcon from "@mui/icons-material/FavoriteBorderOutlined";
import StarIcon from "@mui/icons-material/Star";
import {
  alpha,
  Button, IconButton, Skeleton,
  Tooltip,
  Typography,
  useTheme,
} from "@mui/material";
import { Box, Stack } from "@mui/system";
import { useEffect, useState } from "react";
import FavoriteIcon from "@mui/icons-material/Favorite";
import { useAddStoreToWishlist } from "api-manage/hooks/react-query/wish-list/useAddStoreToWishLists";
import { useWishListStoreDelete } from "api-manage/hooks/react-query/wish-list/useWishListStoreDelete";
import CustomImageContainer from "components/CustomImageContainer";
import VideoPlayerWithCenteredControl from "components/home/paid-ads/VideoPlayerWithCenteredControl";
import { getModule } from "helper-functions/getLanguage";
import { t } from "i18next";
import { useRouter } from "next/router";
import toast from "react-hot-toast";
import { useDispatch, useSelector } from "react-redux";
import { addWishListStore, removeWishListStore } from "redux/slices/wishList";
import { not_logged_in_message } from "utils/toasterMessages";
import useTextEllipsis from "api-manage/hooks/custom-hooks/useTextEllipsis";

const AdsCard = (props) => {
  const {
    item,
    activeSlideData,
    onlyShimmer,
  } = props;
  const router = useRouter();
  const theme = useTheme();
  const isElectronicsModule = String(getModule()?.slug ?? "").trim().toLowerCase() === "teqnika";
  const dispatch = useDispatch();
  const [playing, setPlaying] = useState(false);
  const { wishLists } = useSelector((state) => state.wishList);
  const [isWishlisted, setIsWishlisted] = useState(false);
  const { mutate: addFavoriteMutation } = useAddStoreToWishlist();
  const { mutate } = useWishListStoreDelete();
  const { ref: textRef, isEllipsed } = useTextEllipsis(item?.title);

  useEffect(() => {
    wishlistItemExistHandler();
  }, [wishLists]);
  const wishlistItemExistHandler = () => {
    if (wishLists?.store?.find((wishItem) => wishItem.id === item?.store?.id)) {
      setIsWishlisted(true);
    } else {
      setIsWishlisted(false);
    }
  };
  const addToWishlistHandler = (e) => {
    e.stopPropagation();
    let token = undefined;
    if (typeof window !== "undefined") {
      token = localStorage.getItem("token");
    }
    if (token) {
      addFavoriteMutation(item?.store?.id, {
        onSuccess: (response) => {
          if (response) {
            dispatch(addWishListStore(item?.store));
            setIsWishlisted(true);
            toast.success(response?.message);
          }
        },
        onError: (error) => {
          toast.error(error.response.data.message);
        },
      });
    } else toast.error(t(not_logged_in_message));
  };
  const removeFromWishlistHandler = (e) => {
    e.stopPropagation();
    const onSuccessHandlerForDelete = (res) => {
      dispatch(removeWishListStore(item?.store?.id));
      setIsWishlisted(false);
      toast.success(res.message, {
        id: "wishlist",
      });
    };
    mutate(item?.store?.id, {
      onSuccess: onSuccessHandlerForDelete,
      onError: (error) => {
        toast.error(error.response.data.message);
      },
    });
  };

  useEffect(() => {
    setPlaying(
      item?.add_type === "video_promotion" &&
        item?.id === activeSlideData?.id
    );
  }, [activeSlideData?.id, item?.add_type, item?.id]);
  const handleClick = (e) => {
    e.stopPropagation();
    handleStoreRedirect(item?.store, router);
  };
  const hasAverageRating =
    item?.average_rating !== null && item?.average_rating !== undefined;
  const hasReviewCount =
    item?.reviews_comments_count !== null &&
    item?.reviews_comments_count !== undefined;
  const showRating =
    item?.is_rating_active === 1 &&
    hasAverageRating &&
    Number(item?.average_rating) > 0;
  const showReviewCount =
    item?.is_review_active === 1 &&
    hasReviewCount &&
    Number(item?.reviews_comments_count) > 0;
  const shouldShowRatingReview = showRating || showReviewCount;
  const storeBannerFrame = {
    height: { xs: "auto", sm: "200px" },
    aspectRatio: { xs: "2 / 1", sm: "auto" },
  };
  const bannerSkeletonFrame = !item || item.add_type === "store_promotion"
    ? storeBannerFrame
    : { height: "200px" };

  return (
    <Box sx={{
      maxWidth: "450px",
      cursor: "pointer",
      transition: "all 0.3s ease",
      "&:hover": {
        boxShadow: theme.shadows[6],
      }
    }}>
      {onlyShimmer ? (
        <Stack
          onClick={(e) => handleClick(e)}
          sx={{
            position: "relative",
            margin: "0px 20px -110px",
            borderRadius: "10px",
          }}
        >
          <Skeleton variant="rounded" width="100%" sx={bannerSkeletonFrame} />
        </Stack>
      ) : (
        <>
          {item?.add_type === "store_promotion" ? (
            <Stack
              onClick={(e) => handleClick(e)}
              sx={{
                position: "relative",
                margin: "0px 20px -110px",
                borderRadius: "10px",
              }}
            >
              <Stack position="relative">
                {shouldShowRatingReview && (
                  <Stack
                    width="fit-content"
                    position="absolute"
                    bottom="10px"
                    right="10px"
                    alignItems="center"
                    zIndex="1"
                    flexDirection="row"
                    backgroundColor={theme.palette.primary.main}
                    borderRadius="6px"
                    padding="5px"
                    gap="5px"
                  >
                    {showRating && (
                      <>
                        <StarIcon
                          sx={{
                            fontSize: "18px",
                            color: (theme) => theme.palette.neutral[100],
                          }}
                        />
                        <Typography
                          color={theme.palette.neutral[100]}
                          fontSize="14px"
                          fontWeight="600"
                        >
                          {Number(item?.average_rating).toFixed(1)}
                        </Typography>
                      </>
                    )}
                    {showReviewCount && (
                      <Typography
                        color={theme.palette.neutral[100]}
                        fontSize="14px"
                      >
                        ({item?.reviews_comments_count})
                      </Typography>
                    )}
                  </Stack>
                )}

                <CustomImageContainer
                  boxShadow={
                    theme.palette.mode === "dark"
                      ? "0px 15px 30px rgba(0, 0, 0, 0.8)"
                      : "0px 15px 30px rgba(150, 150, 154, 0.40)"
                  }
                  src={item?.cover_image_full_url}
                  width="100%"
                  sx={{
                    ...storeBannerFrame,
                    "& img": {
                      position: { xs: "absolute", sm: "static" },
                      inset: 0,
                      objectFit: { xs: "contain", sm: "cover" },
                    },
                  }}
                  borderRadius="10px"
                  bg="#ddd"
                />
              </Stack>
            </Stack>
          ) : (
            <VideoPlayerWithCenteredControl
              playing={playing}
              video={item?.video_attachment_full_url}
              isMargin={true}
            />
          )}
        </>
      )}

      <Stack
        onClick={(e) => handleClick(e)}
        paddingTop="130px"
        paddingBottom="20px"
        paddingInline="25px"
        sx={{
          boxShadow: "0px -4.412px 29.412px rgba(150, 150, 154, 0.20)",
          width: "100%",
          height: "100%",
          borderRadius: "15px",
          backgroundColor: (theme) => theme.palette.neutral[100],
        }}
      >
        {item?.add_type === "store_promotion" ? (
          <Stack flexDirection="row" gap="1rem" width="100%">
            <Stack
              sx={{
                border: `1px solid ${alpha(theme.palette.primary.main, 0.5)}`,
                borderRadius: "50%",
              }}
            >
              {onlyShimmer ? (<Skeleton variant="circular" width={70} height={70} />) : (<CustomImageContainer
                src={item?.profile_image_full_url}
                width="70px"
                height="70px"
                objectFit="cover"
                borderRadius="50%"
              />)}
            </Stack>
            <Stack width={0} flexGrow={1}>
              <Stack
                flexDirection="row"
                gap=".6rem"
                width="100%"
                justifyContent="space-between"
                alignItems="center"
              >
                <Tooltip
                  title={item?.title || ""}
                  placement="bottom"
                  arrow
                  disableHoverListener={!isEllipsed}
                  componentsProps={{
                    tooltip: {
                      sx: {
                        bgcolor: (theme) => theme.palette.toolTipColor,
                        "& .MuiTooltip-arrow": {
                          color: (theme) => theme.palette.toolTipColor,
                        },
                      },
                    },
                  }}
                >
                  <Typography
                    ref={textRef}
                    sx={{
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      display: "-webkit-box",
                      WebkitLineClamp: "1",
                      WebkitBoxOrient: "vertical",

                      whiteSpace: "wrap",
                      wordWrap: "break-word",
                    }}
                    color={theme.palette.neutral[1000]}
                    fontSize={{ xs: "16px", sm: "18px", md: "20px" }}
                    fontWeight="600"
                    component="h3"
                  >
                    {onlyShimmer ? <Skeleton width="70%" variant="text" /> : item?.title}
                  </Typography>
                </Tooltip>
                {!isWishlisted ? (
                  <IconButton
                    onClick={(e) => addToWishlistHandler(e)}
                    sx={{
                      flexShrink: 0,
                      transition: "all 0.3s ease",
                      "&:hover": {
                        backgroundColor: (theme) => theme.palette.primary.main,
                        "& svg": {
                          color: "#fff",
                        }
                      }
                    }}
                  >
                    <FavoriteBorderOutlinedIcon color="primary" />
                  </IconButton>
                ) : (
                  <FavoriteIcon
                    onClick={(e) => removeFromWishlistHandler(e)}
                    color="primary"
                    sx={{
                      fontSize: {
                        xs: "16px",
                        sm: "18px",
                        md: "20px",
                      },
                    }}
                  />
                )}
              </Stack>
              {onlyShimmer ? (
                <Typography
                  fontSize={{ xs: "13px", sm: "14px", md: "14px" }}
                  width="50%"
                >
                  <Stack>
                    <Skeleton width="100%" variant="text" />
                    <Skeleton width="100%" variant="text" />
                  </Stack>
                </Typography>
              ) : (
                <Typography
                  sx={{
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    display: "-webkit-box",
                    WebkitLineClamp: "2",
                    WebkitBoxOrient: "vertical",
                  }}
                  fontSize={{ xs: "13px", sm: "14px", md: "14px" }}
                  color={theme.palette.neutral[500]}
                >
                  {item?.description}
                </Typography>
              )}
            </Stack>
          </Stack>
        ) : (
          <>
            <Typography
              sx={{
                overflow: "hidden",
                textOverflow: "ellipsis",
                display: "-webkit-box",
                WebkitLineClamp: "1",
                WebkitBoxOrient: "vertical",
                color: (theme) => theme.palette.neutral[1000],
              }}
              fontSize={{ xs: "16px", sm: "18px", md: "20px" }}
              fontWeight="600"
            >
              {onlyShimmer ? <Skeleton width="70%" variant="text" /> : item?.title}
            </Typography>
            <Stack
              flexDirection="row"
              gap="20px"
              justifyContent="space-between"
            >
              {onlyShimmer ? (
                <Typography
                  fontSize={{ xs: "13px", sm: "14px", md: "14px" }}
                  width="50%"
                >
                  <Stack>
                    <Skeleton width="100%" variant="text" />
                    <Skeleton width="100%" variant="text" />
                  </Stack>
                </Typography>
              ) : (
                <Typography
                  sx={{
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    display: "-webkit-box",
                    WebkitLineClamp: "2",
                    WebkitBoxOrient: "vertical",
                  }}
                  fontSize={{ xs: "13px", sm: "14px", md: "14px" }}
                  color={theme.palette.neutral[500]}
                >
                  {item?.description}
                </Typography>
              )}

              {isElectronicsModule ? (
                <Button
                  onClick={handleClick}
                  variant="contained"
                  size="small"
                  sx={{ alignSelf: "center", flexShrink: 0, whiteSpace: "nowrap", textTransform: "none" }}
                >
                  {t("View Items")}
                </Button>
              ) : (
                <IconButton
                  onClick={(e) => handleClick(e)}
                  padding="10px"
                  sx={{
                    borderRadius: "10px",
                    border: `1.5px solid ${theme.palette.primary.main}`,
                    transition: "all 0.3s ease",
                    "&:hover": {
                      backgroundColor: theme.palette.primary.main,
                      "& svg": {
                        color: "#fff",
                      }
                    }
                  }}
                >
                  <ArrowForwardSharpIcon color="primary" />
                </IconButton>
              )}
            </Stack>
          </>
        )}
      </Stack>
    </Box>
  );
};

export default AdsCard;
