import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

function redirects() {
  const exports = {};
  const navigations = [];
  const routes = [];
  const source = fs.readFileSync(
    new URL("../src/helper-functions/paymentRedirect.ts", import.meta.url),
    "utf8"
  );
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  vm.runInNewContext(code, {
    exports,
    URL,
    window: {
      location: {
        origin: "https://mili.ge",
        assign: (url) => navigations.push(url),
      },
    },
    require(name) {
      if (name.includes("getApiContent"))
        return { getApiContent: (value) => value?.content ?? value };
      if (name.includes("MainApi")) return { baseUrl: "https://api.mili.ge" };
      throw new Error(`Unexpected redirect fixture import ${name}`);
    },
  });
  return {
    ...exports,
    navigations,
    routes,
    router: { push: (url) => routes.push(url) },
  };
}

test("payment response extraction rejects executable and protocol-relative destinations", () => {
  const fixture = redirects();
  for (const redirect_link of [
    "javascript:alert(1)",
    "//evil.example",
    "https://mili.ge\\@evil.example",
    "data:text/html,evil",
  ]) {
    assert.equal(
      fixture.getRedirectLink({
        data: { identical_code: "ok", content: { redirect_link } },
      }),
      undefined
    );
  }
  assert.equal(
    fixture.getRedirectLink({
      data: {
        identical_code: "ok",
        content: {
          redirect_link: "https://api.mili.ge/payment/keepz/pay?id=fixture",
        },
      },
    }),
    "https://api.mili.ge/payment/keepz/pay?id=fixture"
  );
});

test("navigation only permits same app/configured API/exact Keepz origin", () => {
  const fixture = redirects();
  for (const link of [
    "https://evil.example/pay",
    "https://app.keepz.me.evil.example/pay",
    "https://mili.ge:444/pay",
    "https://person@mili.ge/pay",
    "//mili.ge/pay",
    "javascript:alert(1)",
  ]) {
    assert.equal(fixture.followPaymentRedirect(link, fixture.router), false);
  }
  assert.equal(fixture.navigations.length, 0);
  assert.equal(fixture.routes.length, 0);
  assert.equal(
    fixture.followPaymentRedirect("/profile?page=my-orders", fixture.router),
    true
  );
  assert.deepEqual(fixture.routes, ["/profile?page=my-orders"]);
  assert.equal(
    fixture.followPaymentRedirect(
      "https://app.keepz.me/pay?id=fixture",
      fixture.router
    ),
    true
  );
  assert.deepEqual(fixture.navigations, [
    "https://app.keepz.me/pay?id=fixture",
  ]);
});
