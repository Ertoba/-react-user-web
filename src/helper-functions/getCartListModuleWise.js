import { getCurrentModuleId } from "./getCurrentModuleType";

export const getCartListModuleWise = (cartList) => {
  const moduleId = getCurrentModuleId();
  if (!Array.isArray(cartList) || moduleId == null) return [];
  return cartList.filter(
    (cart) =>
      String(
        cart?.module?.id ?? cart?.module_id ?? cart?.item?.module_id ?? ""
      ) === String(moduleId)
  );
};
