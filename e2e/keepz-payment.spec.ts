import { expect, test } from "@playwright/test";
const fixture = async (request, data?, action = "state") => {
  const response =
    data === undefined
      ? await request.get("http://127.0.0.1:4319/__fixture/state")
      : await request.post(`http://127.0.0.1:4319/__fixture/${action}`, {
          data,
        });
  expect(response.ok()).toBe(true);
  return response.json();
};
const runtimeErrors = new WeakMap();

// Run ONLY against the local QA fixture build (never an actual production
// customer/order). Every payment endpoint and hosted navigation is mocked.
test.describe("WEB-023 / WEB-024 fixture lifecycle", () => {
  test.beforeEach(async ({ page, baseURL, request }, testInfo) => {
    test.skip(
      !/^http:\/\/(127\.0\.0\.1|localhost):4318/.test(baseURL || ""),
      "Requires the isolated .qa mock API/build on port 4318"
    );
    await fixture(request, {}, "reset");
    const errors = [];
    runtimeErrors.set(page, errors);
    page.on("pageerror", (error) =>
      errors.push({ name: error.name, message: error.message })
    );
    await page.addInitScript(
      ({ pending, ecommerce, hasLocation }) => {
        const saveRuntime = (kind, message) => {
          const key = "mili.qa.runtime.errors";
          const errors = JSON.parse(sessionStorage.getItem(key) || "[]");
          errors.push({ kind, message });
          sessionStorage.setItem(key, JSON.stringify(errors));
        };
        window.addEventListener("error", (event) =>
          saveRuntime("error", event.message)
        );
        window.addEventListener("unhandledrejection", (event) =>
          saveRuntime("unhandledrejection", String(event.reason))
        );
        localStorage.setItem(
          "module",
          JSON.stringify({
            id: 1,
            slug: ecommerce ? "ecommerce" : "grocery",
            module_name: "Market",
            module_type: ecommerce ? "ecommerce" : "grocery",
          })
        );
        localStorage.setItem("language-setting", JSON.stringify("en"));
        localStorage.setItem("guest_id", "901");
        localStorage.setItem("zoneid", hasLocation ? "[1]" : "[2]");
        if (hasLocation) {
          localStorage.setItem("location", "QA fixture address");
          localStorage.setItem(
            "currentLatLng",
            JSON.stringify({ lat: 41.7151, lng: 44.8271 })
          );
        }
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
          !testInfo.title.startsWith("Checkout") &&
          !testInfo.title.startsWith("auth"),
        ecommerce: testInfo.title.startsWith("Cart opens from an ecommerce product"),
        hasLocation: !testInfo.title.startsWith("Checkout"),
      }
    );
  });

  test.afterEach(async ({ page }, testInfo) => {
    const domErrors = await page
      .evaluate(() =>
        JSON.parse(sessionStorage.getItem("mili.qa.runtime.errors") || "[]")
      )
      .catch(() => null);
    await testInfo.attach("runtime-errors.json", {
      body: JSON.stringify({ pageErrors: runtimeErrors.get(page), domErrors }),
      contentType: "application/json",
    });
    if (testInfo.status === "passed") {
      expect(domErrors, "No DOM errors/unhandled rejections").toEqual([]);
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
    request,
  }) => {
    await page.goto("/home?module=grocery", { waitUntil: "domcontentloaded" });
    await expect(
      page.getByRole("button", { name: "Close payment window" })
    ).toBeVisible();
    await page.getByRole("button", { name: "Close payment window" }).click();
    expect((await fixture(request)).counts.cancel).toBe(0);
    expect(
      await page.evaluate(() =>
        Boolean(localStorage.getItem("mili.keepz.pending.v1"))
      )
    ).toBe(true);
    await page.getByRole("button", { name: /Continue payment.*901/ }).click();
    await page.getByRole("button", { name: "Cancel unpaid order" }).click();
    await page.getByRole("button", { name: "Keep order", exact: true }).click();
    expect((await fixture(request)).counts.cancel).toBe(0);
    await page.getByRole("button", { name: "Cancel unpaid order" }).click();
    await page.getByRole("button", { name: "Confirm cancellation" }).click();
    await expect(
      page.getByText("Payment canceled", { exact: true })
    ).toBeVisible();
    expect((await fixture(request)).counts.cancel).toBe(1);
    expect(
      await page.evaluate(() => localStorage.getItem("mili.keepz.pending.v1"))
    ).toBe(null);
  });

  test("refresh/focus recover same order; query success cannot override backend pending", async ({
    page,
    request,
  }) => {
    await page.goto("/home?module=grocery&status=success", {
      waitUntil: "domcontentloaded",
    });
    await expect(
      page.getByText("Payment pending", { exact: true })
    ).toBeVisible();
    expect((await fixture(request)).counts.orderPlace).toBe(0);
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(
      page.getByText("Payment pending", { exact: true })
    ).toBeVisible();
    await fixture(request, {
      status: { order_id: 901, state: "paid", payment_status: "paid" },
    });
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(
      page.getByText("Payment confirmed", { exact: true })
    ).toBeVisible();
    const counters = (await fixture(request)).counts;
    expect(counters.status).toBeGreaterThanOrEqual(3);
    expect(counters.orderPlace).toBe(0);
  });

  test("unsafe hosted URL cannot navigate or discard the pending order", async ({
    page,
    request,
  }) => {
    await fixture(request, {
      intent: {
        order_id: 901,
        checkout_url: "https://app.keepz.me.evil.test/pay",
        amount: 15.5,
        currency: "GEL",
      },
    });
    await page.goto("/home?module=grocery", { waitUntil: "domcontentloaded" });
    await page
      .getByRole("button", { name: "Continue securely with Keepz" })
      .click();
    await expect(
      page.getByText("The payment link is not trusted.", { exact: true })
    ).toBeVisible();
    await expect(page.getByTitle("Payment · Keepz")).toHaveCount(0);
    expect(new URL(page.url()).hostname).toMatch(/127\.0\.0\.1|localhost/);
    expect(
      await page.evaluate(() =>
        Boolean(localStorage.getItem("mili.keepz.pending.v1"))
      )
    ).toBe(true);
  });

  test("Keepz opens in the payment sheet and a framed return rechecks the order", async ({
    page,
    request,
    baseURL,
  }) => {
    const checkout = "/checkout?keepz_order=901?flag=success";
    await page.route("https://app.keepz.me/pay?fixture=local", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><h1>Keepz provider fixture</h1><a href="${baseURL}${checkout}">Return to MILI</a>`,
      })
    );
    await page.goto("/home?module=grocery", { waitUntil: "domcontentloaded" });
    const originalPage = page.url();
    const sheet = page.getByRole("dialog", { name: "Keepz" });
    await sheet.getByRole("button", { name: "Continue securely with Keepz" }).click();
    const iframe = sheet.getByTitle("Payment · Keepz");
    await expect(iframe).toBeVisible();
    await expect(iframe).toHaveAttribute(
      "sandbox", "allow-forms allow-scripts allow-same-origin"
    );
    const frame = page.frameLocator('iframe[title="Payment · Keepz"]');
    await expect(frame.getByRole("heading", { name: "Keepz provider fixture" })).toBeVisible();
    expect(page.url()).toBe(originalPage);

    const returned = page.waitForResponse((response) =>
      response.url().endsWith(checkout)
    );
    await frame.getByRole("link", { name: "Return to MILI" }).click();
    expect(await (await returned).text()).toBe("<!doctype html><title>Keepz</title>");
    await expect(iframe).toHaveCount(0);
    await expect(sheet.getByText("Payment pending", { exact: true })).toBeVisible();
    expect(page.url()).toBe(originalPage);

    await fixture(request, {
      status: { order_id: 901, state: "paid", payment_status: "paid" },
    });
    await sheet.getByRole("button", { name: "Check payment status" }).click();
    await expect(sheet.getByText("Payment confirmed", { exact: true })).toBeVisible();
    expect((await fixture(request)).counts.intent).toBe(1);
    expect((await fixture(request)).counts.orderPlace).toBe(0);
  });

  test("canonical unknown and literal review never permit another payment", async ({
    page,
    request,
  }) => {
    await fixture(request, {
      status: { order_id: 901, state: "unknown", payment_status: "unpaid" },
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
    const reads = (await fixture(request)).counts.status;
    await page.getByRole("button", { name: "Check payment status" }).click();
    await expect
      .poll(async () => (await fixture(request)).counts.status)
      .toBeGreaterThan(reads);
    await fixture(request, {
      status: {
        order_id: 901,
        state: "review",
        payment_status: "paid",
        provider_status: "SUCCESS",
      },
    });
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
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
    request,
  }) => {
    await fixture(request, { cartQuantity: 2 });
    await page.goto("/home?module=grocery", { waitUntil: "domcontentloaded" });
    const action = page.getByRole("button", {
      name: "View cart: 5",
      exact: true,
    });
    await expect(action).toBeVisible();
    await expect(page.locator("[data-global-cart-target]:visible")).toHaveCount(
      1
    );
    await fixture(request, { cartQuantity: 4 });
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

  test("Cart opens from an ecommerce product immediately after adding an item", async ({
    page,
    request,
  }) => {
    await fixture(request, { ecommerceCart: true });
    await page.goto("/product/1?module=1", { waitUntil: "domcontentloaded" });
    const cart = page.getByRole("button", { name: "View cart: 1", exact: true });
    await expect(cart).toHaveCount(0);
    await page.getByRole("button", { name: "Add To Cart", exact: true }).click();
    await expect(cart).toBeVisible();
    await expect(page.locator("[data-global-cart-target]:visible")).toHaveCount(1);
    await cart.click();
    await expect(page.getByText("All Cart", { exact: true })).toBeVisible();
    await expect(page).toHaveURL(/\/product\/1/);
  });

  test("Checkout shows store-zone payment options before a delivery address is selected", async ({
    page,
    request,
  }) => {
    await fixture(request, { cartQuantity: 2, checkoutZonePayments: true });
    await page.goto("/checkout?page=cart&store_id=1", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Select payment method" }).click();
    await expect(page.getByText("Cash On Delivery", { exact: true }).last()).toBeVisible();
    await page.getByText("Keepz", { exact: true }).click();
    await page.getByRole("button", { name: "Proceed", exact: true }).click();
    await page.getByRole("button", { name: "Confirm Order", exact: true }).click();
    await expect(page.getByText("Please select a delivery address.", { exact: true })).toBeVisible();
    expect((await fixture(request)).counts.orderPlace).toBe(0);
  });

  test("closing during a delayed intent never navigates or cancels the order", async ({
    page,
    request,
  }) => {
    await fixture(request, { delayIntent: true });
    await page.goto("/home?module=grocery", { waitUntil: "domcontentloaded" });
    await page
      .getByRole("button", { name: "Continue securely with Keepz" })
      .click();
    await expect
      .poll(async () => (await fixture(request)).counts.intent)
      .toBe(1);
    await page.getByRole("button", { name: "Close payment window" }).click();
    await fixture(request, {}, "release");
    await expect
      .poll(async () => (await fixture(request)).counts.intentFinished)
      .toBe(1);
    await expect(
      page.getByRole("button", { name: /Continue payment.*901/ })
    ).toBeVisible();
    expect((await fixture(request)).counts.cancel).toBe(0);
    expect(new URL(page.url()).hostname).toMatch(/127\.0\.0\.1|localhost/);
  });
  test("auth transition discovers a saved server order without creating or preparing another", async ({
    page,
    request,
  }) => {
    await page.goto("/home?module=grocery", { waitUntil: "domcontentloaded" });
    await expect
      .poll(async () => (await fixture(request)).counts.recoverable)
      .toBeGreaterThanOrEqual(1);
    await expect(
      page.getByRole("button", { name: "Close payment window" })
    ).toHaveCount(0);
    await fixture(request, {
      recoverable: { recoverable: true, order_id: 901, module_id: 1 },
    });
    await page.evaluate(() => {
      localStorage.setItem("token", "fixture-auth-token");
      window.dispatchEvent(new Event("focus"));
      window.dispatchEvent(new Event("focus"));
    });
    await expect(
      page.getByText("Payment pending", { exact: true })
    ).toBeVisible();
    const counters = (await fixture(request)).counts;
    expect(counters.recoverable).toBeLessThanOrEqual(3);
    expect(counters.mutations).toBe(0);
    expect(
      await page.evaluate(
        () =>
          JSON.parse(localStorage.getItem("mili.keepz.pending.v1") || "null")
            ?.orderId
      )
    ).toBe("901");
  });

  test("direct same-origin transport survives reload without route fulfillment", async ({
    page,
    request,
  }) => {
    await fixture(request, {
      status: { order_id: 901, state: "unknown", payment_status: "unpaid" },
    });
    await page.goto("/home?module=grocery", { waitUntil: "domcontentloaded" });
    await expect(
      page.getByText(
        "Payment status is unavailable. Check again before retrying.",
        { exact: true }
      )
    ).toBeVisible();
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(
      page.getByText(
        "Payment status is unavailable. Check again before retrying.",
        { exact: true }
      )
    ).toBeVisible();
  });
});
