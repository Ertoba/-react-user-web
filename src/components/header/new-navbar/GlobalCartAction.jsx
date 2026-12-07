import { Badge, Box, IconButton, Typography } from "@mui/material";
import ShoppingCartOutlinedIcon from "@mui/icons-material/ShoppingCartOutlined";
import { useEffect, useRef, useState } from "react";
import { useSelector } from "react-redux";
import { useRouter } from "next/router";
import { useTranslation } from "react-i18next";
import { getCartListModuleWise } from "helper-functions/getCartListModuleWise";
import { getCurrentModuleType } from "helper-functions/getCurrentModuleType";
import {
  cartActionAllowed,
  cartQuantity,
  openGlobalCart,
} from "helper-functions/globalCart.mjs";
import useGetGroupedCart from "api-manage/hooks/react-query/add-cart/useGetGroupedCart";
import { useKeepzPaymentContext } from "components/payment/KeepzPaymentProvider";
import AllCartDrawer from "./AllCartDrawer";

const useCurrentCart = () => {
  const { cartList } = useSelector((state) => state.cart);
  const moduleType =
    useSelector((state) => state.utilsData.selectedModule?.module_type) ??
    getCurrentModuleType();
  return {
    cartList,
    moduleType,
    quantity: cartQuantity(getCartListModuleWise(cartList)),
  };
};

// All header variants delegate to the one shell drawer. The empty icon is
// omitted; rental/parcel maintain their separate business flows.
export function GlobalCartInlineAction() {
  const router = useRouter();
  const { t } = useTranslation();
  const { moduleType, quantity } = useCurrentCart();
  if (!quantity || !cartActionAllowed(router.pathname, moduleType)) return null;
  return (
    <IconButton
      data-global-cart-inline="true"
      data-global-cart-target="true"
      aria-label={`${t("View cart")}: ${quantity}`}
      onClick={openGlobalCart}
      sx={{ minWidth: 44, minHeight: 44, flexShrink: 0 }}
    >
      <Badge badgeContent={quantity} max={99} color="primary">
        <ShoppingCartOutlinedIcon sx={{ fontSize: "1.375rem" }} />
      </Badge>
    </IconButton>
  );
}

export default function GlobalCartAction() {
  const router = useRouter();
  const { t } = useTranslation();
  const { cartList, moduleType, quantity } = useCurrentCart();
  const { refetch } = useGetGroupedCart();
  const payment = useKeepzPaymentContext();
  const [open, setOpen] = useState(false);
  const [inlineVisible, setInlineVisible] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const animation = useRef(null);
  const lastImage = useRef(null);
  const recentAddition = useRef(false);
  const allowed =
    cartActionAllowed(router.pathname, moduleType) && !payment?.open;

  useEffect(() => {
    const show = () => {
      setOpen(true);
      refetch();
    };
    const capture = (event) => {
      lastImage.current = null;
      // Snapshot only the product image nearest the user action; never create
      // a queue of stale animations or infer a product from an unrelated image.
      let node = event.target;
      for (
        let depth = 0;
        node instanceof Element && depth < 6;
        depth += 1, node = node.parentElement
      ) {
        const image = node.querySelector?.("img");
        if (!image || !image.currentSrc) continue;
        const rect = image.getBoundingClientRect();
        if (
          rect.width > 24 &&
          rect.height > 24 &&
          rect.top >= 0 &&
          rect.top < window.innerHeight
        ) {
          lastImage.current = { src: image.currentSrc, rect, time: Date.now() };
          break;
        }
      }
    };
    const added = () => {
      recentAddition.current = true;
      setAnnouncement("");
      requestAnimationFrame(() => setAnnouncement(t("Cart updated")));
      // Cart quantity is not incremented here. Existing query invalidation
      // supplies the server-confirmed state through Redux.
    };
    window.addEventListener("mili:cart-open", show);
    window.addEventListener("mili:cart-added", added);
    document.addEventListener("pointerdown", capture, true);
    return () => {
      window.removeEventListener("mili:cart-open", show);
      window.removeEventListener("mili:cart-added", added);
      document.removeEventListener("pointerdown", capture, true);
      animation.current?.remove();
    };
  }, [refetch, t]);

  useEffect(() => {
    // Re-evaluate after route/header changes and when a collapsing header
    // scrolls away. Only one visible global action is rendered at a time.
    const measure = () =>
      setInlineVisible(
        [...document.querySelectorAll("[data-global-cart-inline]")].some(
          (element) => {
            const rect = element.getBoundingClientRect();
            const visible = getComputedStyle(element);
            return (
              rect.width > 0 &&
              rect.height > 0 &&
              rect.bottom > 0 &&
              rect.top < window.innerHeight &&
              visible.visibility !== "hidden" &&
              visible.display !== "none"
            );
          }
        )
      );
    measure();
    window.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    const observer = new MutationObserver(measure);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, [router.asPath, quantity]);

  useEffect(() => {
    if (!recentAddition.current || !quantity || !allowed) return;
    recentAddition.current = false;
    animation.current?.remove();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const source = lastImage.current;
    const target = [
      ...document.querySelectorAll("[data-global-cart-target]"),
    ].find((element) => element.getBoundingClientRect().width > 0);
    if (
      !source ||
      Date.now() - source.time > 6000 ||
      !target ||
      typeof target.animate !== "function"
    )
      return;
    const end = target.getBoundingClientRect();
    const image = document.createElement("img");
    image.src = source.src;
    image.alt = "";
    image.setAttribute("aria-hidden", "true");
    Object.assign(image.style, {
      position: "fixed",
      left: `${source.rect.left}px`,
      top: `${source.rect.top}px`,
      width: `${source.rect.width}px`,
      height: `${source.rect.height}px`,
      objectFit: "cover",
      borderRadius: "12px",
      pointerEvents: "none",
      zIndex: "1299",
    });
    document.body.appendChild(image);
    animation.current = image;
    const effect = image.animate(
      [
        { transform: "translate(0,0) scale(1)", opacity: 0.8 },
        {
          transform: `translate(${
            end.left + end.width / 2 - source.rect.left - source.rect.width / 2
          }px,${
            end.top + end.height / 2 - source.rect.top - source.rect.height / 2
          }px) scale(0.15)`,
          opacity: 0,
        },
      ],
      { duration: 340, easing: "ease-in", fill: "forwards" }
    );
    effect.finished.finally(() => image.remove()).catch(() => {});
    return () => {
      effect.cancel();
      image.remove();
    };
  }, [quantity, allowed, router.asPath]);

  useEffect(() => {
    setOpen(false);
    animation.current?.remove();
    recentAddition.current = false;
  }, [router.asPath]);

  return (
    <>
      {allowed && quantity > 0 && !inlineVisible && (
        <IconButton
          data-global-cart-target="true"
          aria-label={`${t("View cart")}: ${quantity}`}
          onClick={() => {
            setOpen(true);
            refetch();
          }}
          sx={{
            position: "fixed",
            top: "calc(12px + env(safe-area-inset-top))",
            insetInlineEnd: 12,
            zIndex: (theme) => theme.zIndex.appBar + 1,
            minWidth: 48,
            minHeight: 48,
            backgroundColor: "background.paper",
            boxShadow: 3,
            "&:hover": { backgroundColor: "background.paper" },
          }}
        >
          <Badge badgeContent={quantity} color="primary" max={99}>
            <ShoppingCartOutlinedIcon />
          </Badge>
        </IconButton>
      )}
      <Typography
        component="span"
        role="status"
        aria-live="polite"
        sx={{
          position: "absolute",
          width: 1,
          height: 1,
          p: 0,
          m: -1,
          overflow: "hidden",
          clip: "rect(0,0,0,0)",
          whiteSpace: "nowrap",
          border: 0,
        }}
      >
        {announcement}
      </Typography>
      <AllCartDrawer
        open={open && allowed}
        onClose={() => setOpen(false)}
        cartData={cartList}
        refetch={refetch}
      />
    </>
  );
}
