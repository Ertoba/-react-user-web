import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const source = (path) =>
  readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
const card = source("components/cards/ProductCard.js");
const hook = source("api-manage/hooks/react-query/add-cart/useAddCartItem.js");
const slice = (code, start, end) => {
  const from = code.indexOf(start);
  const to = code.indexOf(end, from);
  assert.ok(from >= 0 && to > from);
  return code.slice(from, to);
};

const exports = {};
runInNewContext(
  ts.transpileModule(source("api-manage/getApiContent.ts"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText,
  { exports },
);

function setup({ cartList = [], response, product }) {
  const requests = [];
  const added = [];
  const errors = [];
  const success = [];
  let prompts = 0;
  let mutation;
  const item = { id: 536, store_id: 20, price: 50, quantity: 1, ...product };
  const addData = runInNewContext(
    slice(hook, "const addData =", "export default") + "\naddData",
    {
      item_add_to_cart: "api/v1/customer/cart/add",
      MainApi: {
        post: async (url, body) => {
          requests.push({ url, body });
          return { data: response };
        },
      },
    },
  );
  const handlers = runInNewContext(
    [
      slice(card, "  const handleCloseForClearCart", "  const handleBadge"),
      slice(card, "  const handleSuccess =", "  const addToCart ="),
      "({ addToCartHandler, handleCloseForClearCart })",
    ].join("\n"),
    {
      state: { modalData: [item] },
      cartList,
      isInCart: false,
      getGuestId: () => "test-guest",
      addToMutate: (payload, callbacks) => {
        mutation = addData(payload).then(callbacks.onSuccess, callbacks.onError);
      },
      handleClearCartModalOpen: () => { prompts++; },
      getApiList: exports.getApiList,
      reduxDispatch: (action) => added.push(action),
      setCart: (value) => value,
      t: (key) => key,
      toast: {
        success: (value) => success.push(value),
        error: (value) => errors.push(value),
      },
      dispatch: () => {},
      ACTION: {},
      onErrorResponse: (error) => { throw error; },
    },
  );
  return {
    ...handlers, requests, added, errors, success,
    prompts: () => prompts,
    done: () => mutation,
  };
}

const line = { id: 7, item: { id: 536, store_id: 20 }, quantity: 1, price: 50 };

test("brand search grid and list use the corrected ProductCard", () => {
  const results = source("components/search/SideBarWithData.js");
  assert.match(results, /import ProductCard.*from "\.\.\/cards\/ProductCard"/);
  assert.equal([...results.matchAll(/<ProductCard\s+key=\{product\?\.id\}\s+item=\{product\}/g)].length, 2);
});

test("search card sends the seller ID and the product body, and handles v4.2 success", async () => {
  const browser = setup({
    response: {
      identical_code: "default_store_201",
      content: { data: [line, { id: 8, item: { id: 999 } }] },
    },
  });
  browser.addToCartHandler();
  await browser.done();
  assert.equal(browser.requests.length, 1);
  const [{ url, body }] = browser.requests;
  assert.equal(url, "api/v1/customer/cart/add?store_id=20");
  assert.equal(body.item_id, 536);
  assert.equal(body.quantity, 1);
  assert.equal(body.guest_id, "test-guest");
  assert.equal(browser.added[0].cartItemId, 7);
  assert.equal(browser.success.length, 1);
});

test("same-store cart accepts the legacy response; cross-store confirm keeps the product's seller ID", async () => {
  for (const existingStore of [20, 55]) {
    const browser = setup({ cartList: [{ store_id: existingStore }], response: [line] });
    browser.addToCartHandler();
    if (existingStore !== 20) {
      assert.equal(browser.prompts(), 1);
      assert.equal(browser.requests.length, 0);
      browser.handleCloseForClearCart("add-item");
    }
    await browser.done();
    assert.equal(browser.requests[0].url, "api/v1/customer/cart/add?store_id=20");
    assert.equal(browser.added[0].id, 536);
  }
});

test("search card does not submit a request without a seller", () => {
  const browser = setup({ product: { store_id: undefined } });
  browser.addToCartHandler();
  assert.equal(browser.requests.length, 0);
  assert.equal(browser.errors.length, 1);
});
