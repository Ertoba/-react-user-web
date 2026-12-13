// Amounts are already in GEL; currency signs are for presentation only.
export const SEARCH_PRICE_RANGE_MAX = 20000;
export const formatSearchPrice = (amount) => `${Number(amount).toLocaleString()} ₾`;

export function getSearchPriceBounds(range, currentTab) {
  if (currentTab !== 0 || !Array.isArray(range)) return {};
  const [min, max] = range.map(Number);
  if (!Number.isFinite(min) || !Number.isFinite(max) || min < 0 || min > max) return {};
  return {
    ...(min > 0 ? { price_min: min } : {}),
    ...(max < SEARCH_PRICE_RANGE_MAX ? { price_max: max } : {}),
  };
}
