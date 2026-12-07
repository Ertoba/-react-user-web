import { expect, test } from "@playwright/test";
const store = {
  id: 1,
  slug: "qa-store",
  name: "Fixture shop",
  module_id: 1,
  module_type: "grocery",
  logo_full_url: "http://127.0.0.1:4319/fixture.svg",
  delivery_time: "20-30 min",
  active: true,
  open: 1,
};
const item = {
  id: 1,
  name: "Fixture item",
  module_id: 1,
  module_type: "grocery",
  store_id: 1,
  image_full_url: "http://127.0.0.1:4319/fixture.svg",
  price: 12.5,
  stock: 50,
  variations: [],
  food_variations: [],
  addons: [],
};
const cartItem = {
  id: 1,
  item_id: 1,
  item,
  quantity: 1,
  price: 12.5,
  variation: [],
  add_on_ids: [],
  add_on_qtys: [],
};
const corsHeaders = {
  "Access-Control-Allow-Origin": "http://127.0.0.1:4318",
  "Access-Control-Allow-Credentials": "true",
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "accept, content-type, authorization, moduleid, latitude, longitude, zoneid, x-localization, x-software-id, x-mili-checkout-client, idempotency-key, ngrok-skip-browser-warning",
  "Access-Control-Max-Age": "600",
};
const preflight = async (route) => {
  if (route.request().method() !== "OPTIONS") return false;
  await route.fulfill({ status: 204, headers: corsHeaders });
  return true;
};
const runtimeErrors = new WeakMap();

// Run ONLY against the local QA fixture build (never an actual production
// customer/order). Every payment endpoint and hosted navigation is mocked.
test.describe("WEB-023 / WEB-024 fixture lifecycle", () => {
  test.beforeEach(async ({ page, baseURL }, testInfo) => {
    test.skip(
      !/^http:\/\/(127\.0\.0\.1|localhost):4318/.test(baseURL || ""),
      "Requires the isolated .qa mock API/build on port 4318"
    );
    const errors = [];
    runtimeErrors.set(page, errors);
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/*", async (route) => {
      const host = new URL(route.request().url()).hostname;
      if (["localhost", "127.0.0.1"].includes(host)) return route.continue();
      return route.abort("blockedbyclient");
    });
    await page.addInitScript(
      ({ pending }) => {
        localStorage.setItem(
          "module",
          JSON.stringify({
            id: 1,
            slug: "grocery",
            module_name: "Market",
            module_type: "grocery",
          })
        );
        localStorage.setItem("language-setting", JSON.stringify("en"));
        localStorage.setItem("guest_id", "901");
        localStorage.setItem("location", "QA fixture address");
        localStorage.setItem("zoneid", "[1]");
        localStorage.setItem(
          "currentLatLng",
          JSON.stringify({ lat: 41.7151, lng: 44.8271 })
        );
        if (pending)
          localStorage.setItem(
            "mili.keepz.pending.v1",
            JSON.stringify({
              orderId: "901",
              moduleId: "1",
              method: "keepz",
              ownerMode: "guest",
            })
          );
      },
      {
        pending:
          !testInfo.title.startsWith("Cart") &&
          !testInfo.title.startsWith("auth"),
      }
    );
  });

  test.afterEach(async ({ page }, testInfo) => {
    if (testInfo.status === "passed") {
      expect(
        runtimeErrors.get(page) || [],
        "No uncaught/hydration errors in fixture flow"
      ).toEqual([]);
      await page.screenshot({
        path: testInfo.outputPath("accepted.png"),
        animations: "disabled",
      });
    }
  });

  test("X closes UI without cancellation; explicit cancel confirms once", async ({
    page,
  }) => {
    let cancels = 0;
    await page.route("**/api/v1/customer/order-payment/**", async (route) => {
      if (await preflight(route)) return;
      const path = new URL(route.request().url()).pathname;
      const cancel = path.endsWith("/cancel");
      if (cancel) cancels += 1;
      await route.fulfill({
        headers: corsHeaders,
        json: {
          order_id: 901,
          state: cancel ? "canceled" : "active",
          order_status: cancel ? "canceled" : "failed",
          payment_status: "unpaid",
          amount: 15.5,
          currency: "GEL",
        },
      });
    });
    await page.goto("/home?module=grocery", { waitUntil: "domcontentloaded" });
    await expect(
      page.getByRole("button", { name: "Close payment window" })
    ).toBeVisible();
    await page.getByRole("button", { name: "Close payment window" }).click();
    expect(cancels).toBe(0);
    expect(
      await page.evaluate(() =>
        Boolean(localStorage.getItem("mili.keepz.pending.v1"))
      )
    ).toBe(true);
    await page.getByRole("button", { name: /Continue payment.*901/ }).click();
    await page.getByRole("button", { name: "Cancel unpaid order" }).click();
    await page.getByRole("button", { name: "Keep order", exact: true }).click();
    expect(cancels).toBe(0);
    await page.getByRole("button", { name: "Cancel unpaid order" }).click();
    await page.getByRole("button", { name: "Confirm cancellation" }).click();
    await expect(
      page.getByText("Payment canceled", { exact: true })
    ).toBeVisible();
    expect(cancels).toBe(1);
    expect(
      await page.evaluate(() => localStorage.getItem("mili.keepz.pending.v1"))
    ).toBe(null);
  });

  test("refresh/focus recover same order; query success cannot override backend pending", async ({
    page,
  }) => {
    let reads = 0;
    let paid = false;
    let creates = 0;
    await page.route("**/api/v1/customer/order/place", async (route) => {
      creates += 1;
      await route.abort();
    });
    await page.route("**/api/v1/customer/order-payment/**", async (route) => {
      if (await preflight(route)) return;
      reads += 1;
      await route.fulfill({
        headers: corsHeaders,
        json: {
          order_id: 901,
          state: paid ? "paid" : "active",
          payment_status: paid ? "paid" : "unpaid",
          order_status: "failed",
          amount: 15.5,
          currency: "GEL",
        },
      });
    });
    await page.goto("/home?module=grocery&status=success", { waitUntil: "domcontentloaded" });
    await expect(
      page.getByText("Payment pending", { exact: true })
    ).toBeVisible();
    expect(creates).toBe(0);
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(
      page.getByText("Payment pending", { exact: true })
    ).toBeVisible();
    paid = true;
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(
      page.getByText("Payment confirmed", { exact: true })
    ).toBeVisible();
    expect(reads).toBeGreaterThanOrEqual(3);
    expect(creates).toBe(0);
  });

  test("unknown/offline remains pending and unsafe hosted URL cannot navigate", async ({
    page,
  }) => {
    let canonical = "active";
    await page.route("**/api/v1/customer/order-payment/**", async (route) => {
      if (await preflight(route)) return;
      const intent = route.request().url().endsWith("/intent");
      await route.fulfill({
        headers: corsHeaders,
        json: intent
          ? {
              order_id: 901,
              checkout_url: "https://app.keepz.me.evil.test/pay",
              amount: 15.5,
              currency: "GEL",
            }
          : {
              order_id: 901,
              state: canonical,
              payment_status: canonical === "review" ? "paid" : "unpaid",
            },
      });
    });
    await page.goto("/home?module=grocery", { waitUntil: "domcontentloaded" });
    await page
      .getByRole("button", { name: "Continue securely with Keepz" })
      .click();
    await expect(
      page.getByText("The payment link is not trusted.", { exact: true })
    ).toBeVisible();
    expect(new URL(page.url()).hostname).toMatch(/127\.0\.0\.1|localhost/);
    expect(
      await page.evaluate(() =>
        Boolean(localStorage.getItem("mili.keepz.pending.v1"))
      )
    ).toBe(true);
  });

  test("canonical unknown and literal review never permit another payment", async ({
    page,
  }) => {
    let state = "unknown";
    await page.route("**/api/v1/customer/order-payment/**", async (route) => {
      if (await preflight(route)) return;
      await route.fulfill({
        headers: corsHeaders,
        json: {
          order_id: 901,
          state,
          payment_status: state === "review" ? "paid" : "unpaid",
          provider_status: state === "review" ? "SUCCESS" : null,
        },
      });
    });
    await page.goto("/home?module=grocery", { waitUntil: "domcontentloaded" });
    await expect(
      page.getByText(
        "Payment status is unavailable. Check again before retrying.",
        { exact: true }
      )
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Continue securely with Keepz" })
    ).toBeDisabled();
    state = "review";
    await page.getByRole("button", { name: "Check payment status" }).click();
    await expect(
      page.getByText("Payment changed or refunded. Check your order.", {
        exact: true,
      })
    ).toBeVisible();
    await expect(
      page.getByText("Payment confirmed", { exact: true })
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "View Order Details", exact: true })
    ).toBeVisible();
    expect(
      await page.evaluate(() =>
        Boolean(localStorage.getItem("mili.keepz.pending.v1"))
      )
    ).toBe(true);
  });

  test("Cart has one global action and badge sums server quantities across refresh", async ({
    page,
  }) => {
    let quantity = 2;
    await page.route("**/api/v1/customer/cart/get-all**", async (route) => {
      if (await preflight(route)) return;
      await route.fulfill({
        headers: corsHeaders,
        json: [
          {
            store,
            carts: [
              { ...cartItem, module_id: 1, quantity },
              {
                ...cartItem,
                id: 2,
                item: { ...item, id: 2 },
                module_id: 1,
                quantity: 3,
              },
            ],
          },
        ],
      });
    });
    await page.goto("/home?module=grocery", { waitUntil: "domcontentloaded" });
    const action = page.getByRole("button", {
      name: "View cart: 5",
      exact: true,
    });
    await expect(action).toBeVisible();
    await expect(page.locator("[data-global-cart-target]:visible")).toHaveCount(
      1
    );
    quantity = 4;
    await action.click();
    await expect(page.getByText("All Cart", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "View cart: 7", exact: true })
    ).toBeVisible();
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(
      page.getByRole("button", { name: "View cart: 7", exact: true })
    ).toBeVisible();
  });

  test("closing during a delayed intent never navigates or cancels the order", async ({
    page,
  }) => {
    let intents = 0;
    let cancels = 0;
    let release;
    let finished = false;
    await page.route("**/api/v1/customer/order-payment/**", async (route) => {
      if (await preflight(route)) return;
      const pathname = new URL(route.request().url()).pathname;
      if (pathname.endsWith("/cancel")) cancels += 1;
      if (pathname.endsWith("/intent")) {
        intents += 1;
        await new Promise((resolve) => {
          release = resolve;
        });
        try {
          await route.fulfill({
            headers: corsHeaders,
            json: {
              order_id: 901,
              checkout_url: "https://app.keepz.me/pay?fixture=delayed",
              amount: 15.5,
              currency: "GEL",
            },
          });
        } catch {
          /* the browser correctly aborted its request on close */
        } finally {
          finished = true;
        }
      } else
        await route.fulfill({
          headers: corsHeaders,
          json: { order_id: 901, state: "active", payment_status: "unpaid" },
        });
    });
    await page.goto("/home?module=grocery", { waitUntil: "domcontentloaded" });
    await page
      .getByRole("button", { name: "Continue securely with Keepz" })
      .click();
    await expect.poll(() => intents).toBe(1);
    await page.getByRole("button", { name: "Close payment window" }).click();
    release();
    await expect.poll(() => finished).toBe(true);
    await expect(
      page.getByRole("button", { name: /Continue payment.*901/ })
    ).toBeVisible();
    expect(cancels).toBe(0);
    expect(new URL(page.url()).hostname).toMatch(/127\.0\.0\.1|localhost/);
  });
  test("auth transition discovers a saved server order without creating or preparing another", async ({
    page,
  }) => {
    let authenticated = false;
    let recoveries = 0;
    let mutations = 0;
    await page.route("**/api/v1/customer/order-payment/**", async (route) => {
      if (await preflight(route)) return;
      const pathname = new URL(route.request().url()).pathname;
      if (route.request().method() !== "GET") mutations += 1;
      if (pathname.endsWith("/recoverable")) {
        recoveries += 1;
        await route.fulfill({
          headers: corsHeaders,
          json: authenticated
            ? { recoverable: true, order_id: 901, module_id: 1 }
            : { recoverable: false },
        });
      } else
        await route.fulfill({
          headers: corsHeaders,
          json: { order_id: 901, state: "active", payment_status: "unpaid" },
        });
    });
    await page.route("**/api/v1/customer/order/place", async (route) => {
      mutations += 1;
      await route.abort();
    });
    await page.goto("/home?module=grocery", { waitUntil: "domcontentloaded" });
    await expect.poll(() => recoveries).toBeGreaterThanOrEqual(1);
    await expect(
      page.getByRole("button", { name: "Close payment window" })
    ).toHaveCount(0);
    authenticated = true;
    await page.evaluate(() => {
      localStorage.setItem("token", "fixture-auth-token");
      window.dispatchEvent(new Event("focus"));
      window.dispatchEvent(new Event("focus"));
    });
    await expect(
      page.getByText("Payment pending", { exact: true })
    ).toBeVisible();
    expect(recoveries).toBeLessThanOrEqual(3);
    expect(mutations).toBe(0);
    expect(
      await page.evaluate(
        () =>
          JSON.parse(localStorage.getItem("mili.keepz.pending.v1") || "null")
            ?.orderId
      )
    ).toBe("901");
  });
});
