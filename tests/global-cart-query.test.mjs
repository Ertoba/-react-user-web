import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

function queryFixture(options = {}) {
  const identity = {
    module: { id: 1, module_type: "grocery" },
    token: null,
    guest: "fixture-guest",
  };
  const actions = [];
  const exports = {};
  const source = fs.readFileSync(
    new URL(
      "../src/api-manage/hooks/react-query/add-cart/useGetGroupedCart.js",
      import.meta.url
    ),
    "utf8"
  );
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  vm.runInNewContext(code, {
    exports,
    window: {
      localStorage: { getItem: () => JSON.stringify(identity.module) },
    },
    require(name) {
      if (name === "react-query")
        return { useQuery: (key, query, options) => ({ key, query, options }) };
      if (name === "react-redux")
        return { useDispatch: () => (action) => actions.push(action) };
      if (name.includes("MainApi")) return { get: async () => ({ data: [] }) };
      if (name.includes("ApiRoutes"))
        return { cart_get_all: "/api/v1/customer/cart/get-all" };
      if (name.includes("ErrorResponses"))
        return { onSingleErrorResponse: () => {} };
      if (name.includes("getApiContent"))
        return { getApiList: (value) => value };
      if (name.includes("getToken"))
        return {
          getToken: () => identity.token,
          getGuestId: () => identity.guest,
        };
      if (name.includes("slices/cart"))
        return {
          setCartGroups: (payload) => ({ type: "groups", payload }),
          setCartList: (payload) => ({ type: "rows", payload }),
        };
      if (name.includes("normalizeCartGroups"))
        return {
          normalizeCartGroups: (groups) => groups,
          flattenNormalizedGroups: (groups) =>
            groups.flatMap((group) => group.carts),
        };
      if (name.includes("getCurrentModuleType"))
        return { getCurrentModuleType: () => identity.module.module_type };
      if (name.includes("moduleTypes"))
        return { ModuleTypes: { RENTAL: "rental" } };
      throw new Error(`Unexpected query fixture import ${name}`);
    },
  });
  return { query: exports.default(options), actions, identity };
}

test("grouped cart response from an old module cannot overwrite the selected module", () => {
  const fixture = queryFixture();
  fixture.identity.module = { id: 5, module_type: "shop" };
  fixture.query.options.onSuccess([
    { store: { id: 1 }, carts: [{ quantity: 2 }] },
  ]);
  assert.equal(fixture.actions.length, 0);
});

test("stale guest response cannot overwrite the newly authenticated cart", () => {
  const fixture = queryFixture();
  fixture.identity.token = "fixture-user";
  fixture.query.options.onSuccess([
    { store: { id: 1 }, carts: [{ quantity: 2 }] },
  ]);
  assert.equal(fixture.actions.length, 0);
});

test("query callbacks cannot bypass centralized Redux cart synchronization", () => {
  let notified = 0;
  const fixture = queryFixture({
    onSuccess: () => {
      notified += 1;
    },
  });
  fixture.query.options.onSuccess([
    { store: { id: 1 }, carts: [{ quantity: 2 }] },
  ]);
  assert.equal(notified, 1);
  assert.equal(fixture.actions.length, 2);
  assert.equal(fixture.actions[1].payload[0].quantity, 2);
  assert.equal(fixture.query.options.refetchOnWindowFocus, true);
  assert.equal(fixture.query.options.refetchOnReconnect, true);
  assert.equal(fixture.query.options.staleTime, 0);
});
