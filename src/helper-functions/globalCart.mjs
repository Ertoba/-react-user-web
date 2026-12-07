export const cartQuantity = (rows) =>
  (Array.isArray(rows) ? rows : []).reduce((total, row) => {
    const quantity = Number(row?.quantity);
    return (
      total +
      (Number.isFinite(quantity) && quantity > 0 ? Math.floor(quantity) : 0)
    );
  }, 0);

export const cartActionAllowed = (pathname, moduleType) =>
  ["food", "grocery", "pharmacy", "ecommerce", "shop", "service"].includes(
    moduleType
  ) &&
  ![
    "/checkout",
    "/payment-success",
    "/payment-fail",
    "/payment-cancel",
  ].includes(pathname) &&
  !String(pathname).startsWith("/rental") &&
  !String(pathname).startsWith("/service/checkout");

export const openGlobalCart = () => {
  if (typeof window !== "undefined")
    window.dispatchEvent(new Event("mili:cart-open"));
};

export const notifyCartAdded = () => {
  if (typeof window !== "undefined")
    window.dispatchEvent(new Event("mili:cart-added"));
};
