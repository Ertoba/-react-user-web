import test from "node:test";
import assert from "node:assert/strict";
import { formatSearchPrice, getSearchPriceBounds, SEARCH_PRICE_RANGE_MAX } from "../src/components/home/search/searchPriceRange.mjs";

test("search prices display GEL while API bounds stay numeric", () => {
  assert.match(formatSearchPrice(12.5), / ₾$/);
  assert.deepEqual(getSearchPriceBounds([12.50, 299.99], 0), { price_min: 12.5, price_max: 299.99 });
});

test("default, invalid and store-tab ranges do not add item price filters", () => {
  assert.deepEqual(getSearchPriceBounds([0, SEARCH_PRICE_RANGE_MAX], 0), {});
  assert.deepEqual(getSearchPriceBounds([250, SEARCH_PRICE_RANGE_MAX], 0), { price_min: 250 });
  assert.deepEqual(getSearchPriceBounds([300, 10], 0), {});
  assert.deepEqual(getSearchPriceBounds([10, 300], 1), {});
});
