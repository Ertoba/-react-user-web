// Isolated runtime acceptance for the real React components. No provider call,
// real user, order, SMS or production API is reachable from this runner.
import http from "node:http";
import net from "node:net";
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cartItem, config, item, module, responseFor, store } from "./fixtures.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const workspace = process.env.MILI_WORKSPACE;
if (!workspace) throw new Error("Load ops/Enter-MiliEnvironment.ps1 first");
const results = path.join(workspace, "build-workspace/qa/20261206-keepz-web");
fs.mkdirSync(results, { recursive: true });
const env = {
  ...process.env,
  CI: "",
  MILI_QA: "1",
  NEXT_PUBLIC_BASE_URL: "http://127.0.0.1:4318",
  NEXT_CLIENT_HOST_URL: "http://127.0.0.1:4318",
  NEXT_PUBLIC_SITE_VERSION: "local-qa-keepz-20261206",
  NEXT_PUBLIC_GOOGLE_MAP_KEY: "",
  NEXT_TELEMETRY_DISABLED: "1",
  PLAYWRIGHT_BASE_URL: "http://127.0.0.1:4318",
  PLAYWRIGHT_JSON_OUTPUT_NAME: path.join(results, "results.json"),
};
const log = fs.openSync(path.join(results, "server.log"), "w");
const children = [];
const launch = (entry, args, output = log) => {
  const child = spawn(process.execPath, [entry, ...args], {
    cwd: root,
    env,
    stdio: ["ignore", output, output],
    windowsHide: true,
  });
  children.push(child);
  return child;
};
const complete = (child) =>
  new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", resolve);
  });
// Browser requests use a real local HTTP transport, not route.fulfill(). This
// makes reload/unload acceptance representative of the same-origin proxy.
// Only the Node test client configures these synthetic values/counters.
let scenario;
let releaseIntent;
const reset = () => {
  releaseIntent?.();
  releaseIntent = null;
  scenario = {
    status: {
      order_id: 901,
      state: "active",
      payment_status: "unpaid",
      order_status: "failed",
      amount: 15.5,
      currency: "GEL",
    },
    intent: {
      order_id: 901,
      checkout_url: "https://app.keepz.me/pay?fixture=local",
      amount: 15.5,
      currency: "GEL",
    },
    recoverable: { recoverable: false },
    delayIntent: false,
    cartQuantity: null,
    ecommerceCart: false,
    checkoutZonePayments: false,
    counts: {
      status: 0,
      intent: 0,
      cancel: 0,
      recoverable: 0,
      orderPlace: 0,
      mutations: 0,
      intentFinished: 0,
    },
  };
};
reset();
const api = http.createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "http://127.0.0.1:4318");
  res.setHeader("Access-Control-Allow-Credentials", "true");
  res.setHeader(
    "Access-Control-Allow-Headers",
    req.headers["access-control-request-headers"] || "Content-Type"
  );
  res.setHeader(
    "Access-Control-Allow-Methods",
    "GET, POST, PUT, PATCH, DELETE, OPTIONS"
  );
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }
  const url = new URL(req.url, "http://127.0.0.1:4319");
  if (url.pathname.startsWith("/__fixture/")) {
    if (req.method === "POST") {
      let raw = "";
      for await (const chunk of req) raw += chunk;
      const update = raw ? JSON.parse(raw) : {};
      if (url.pathname === "/__fixture/reset") reset();
      else if (url.pathname === "/__fixture/release") releaseIntent?.();
      else if (url.pathname === "/__fixture/state") {
        for (const key of [
          "status",
          "intent",
          "recoverable",
          "delayIntent",
          "cartQuantity",
          "ecommerceCart",
          "checkoutZonePayments",
        ])
          if (Object.hasOwn(update, key)) scenario[key] = update[key];
      }
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(scenario));
  }
  if (url.pathname === "/fixture.svg") {
    res.setHeader("Content-Type", "image/svg+xml");
    return res.end(
      '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="320"><rect width="480" height="320" rx="24" fill="#e4f4eb"/><path d="M175 110h130v120H175z" fill="#039d55"/></svg>'
    );
  }
  const ecommerceStore = { ...store, module_type: "ecommerce" };
  const ecommerceItem = { ...item, module_type: "ecommerce", store: ecommerceStore };
  const ecommerceCartItem = { ...cartItem, item: ecommerceItem, item_details: ecommerceItem };
  let body;
  if (url.pathname === "/api/v1/customer/order-payment/recoverable") {
    scenario.counts.recoverable += 1;
    body = scenario.recoverable;
  } else if (url.pathname === "/api/v1/customer/order-payment/901/status") {
    scenario.counts.status += 1;
    body = scenario.status;
  } else if (
    url.pathname === "/api/v1/customer/order-payment/901/intent" &&
    req.method === "POST"
  ) {
    scenario.counts.intent += 1;
    scenario.counts.mutations += 1;
    if (scenario.delayIntent)
      await new Promise((resolve) => {
        releaseIntent = resolve;
      });
    body = scenario.intent;
    scenario.counts.intentFinished += 1;
  } else if (
    url.pathname === "/api/v1/customer/order-payment/901/cancel" &&
    req.method === "POST"
  ) {
    scenario.counts.cancel += 1;
    scenario.counts.mutations += 1;
    scenario.status = {
      ...scenario.status,
      state: "canceled",
      order_status: "canceled",
    };
    body = scenario.status;
  } else if (scenario.checkoutZonePayments && url.pathname === "/api/v1/config") {
    const available = req.headers.zoneid === "[1]";
    body = {
      ...config,
      cash_on_delivery: available,
      digital_payment: available,
      digital_payment_info: { ...config.digital_payment_info, digital_payment: available },
      active_payment_method_list: available ? [{ gateway: "keepz", gateway_title: "Keepz" }] : [],
    };
  } else if (scenario.ecommerceCart && url.pathname === "/api/v1/module") {
    body = [{ ...module, module_type: "ecommerce", slug: "ecommerce" }];
  } else if (scenario.ecommerceCart && url.pathname === "/api/v1/items/details/1") {
    body = ecommerceItem;
  } else if (scenario.ecommerceCart && /^\/api\/v1\/stores\/details\//.test(url.pathname)) {
    body = ecommerceStore;
  } else if (scenario.ecommerceCart && url.pathname === "/api/v1/customer/cart/add" && req.method === "POST") {
    scenario.cartQuantity = 1;
    body = [ecommerceCartItem];
  } else if (scenario.ecommerceCart && url.pathname === "/api/v1/customer/cart/get-all") {
    body = scenario.cartQuantity ? [{ store: ecommerceStore, carts: [ecommerceCartItem] }] : [];
  } else if (scenario.ecommerceCart && url.pathname === "/api/v1/customer/cart/list") {
    body = scenario.cartQuantity ? [ecommerceCartItem] : [];
  } else if (url.pathname === "/api/v1/customer/order/place") {
    scenario.counts.orderPlace += 1;
    scenario.counts.mutations += 1;
    res.writeHead(405);
    return res.end(
      JSON.stringify({ message: "Fixture order creation is forbidden" })
    );
  } else if (
    url.pathname === "/api/v1/customer/cart/get-all" &&
    scenario.cartQuantity != null
  ) {
    body = [
      {
        store,
        carts: [
          { ...cartItem, module_id: 1, quantity: scenario.cartQuantity },
          {
            ...cartItem,
            id: 2,
            item: { ...cartItem.item, id: 2 },
            module_id: 1,
            quantity: 3,
          },
        ],
      },
    ];
  } else if (req.method === "POST" && [
    "/api/v1/customer/order/checkout-summary",
    "/api/v1/customer/order/get-Tax",
  ].includes(url.pathname)) {
    body = responseFor(url.pathname, req.method, url.searchParams);
  } else if (req.method !== "GET") {
    res.writeHead(405);
    return res.end(
      JSON.stringify({
        message: "Fixture mutation must be explicitly intercepted by test",
      })
    );
  } else body = responseFor(url.pathname, req.method, url.searchParams);
  res.writeHead(body === undefined ? 501 : 200, {
    "Content-Type": "application/json",
  });
  res.end(JSON.stringify(body ?? { message: "Missing local fixture" }));
});

// Network safety without Playwright route(): routing disables browser caching
// and changes navigation transport. This proxy NEVER connects to an external
// host; HTTPS CONNECT is rejected, and HTTP is loopback-port-allowlisted.
const blockedHosts = new Set();
const proxy = http.createServer((req, res) => {
  let target;
  try {
    target = new URL(req.url);
  } catch {
    res.writeHead(400);
    return res.end();
  }
  if (
    target.protocol !== "http:" ||
    !["127.0.0.1", "localhost"].includes(target.hostname) ||
    !["4318", "4319"].includes(target.port) ||
    target.username ||
    target.password
  ) {
    blockedHosts.add(target.hostname);
    res.writeHead(403);
    return res.end("External network is disabled in MILI QA");
  }
  const upstream = http.request(
    {
      hostname: "127.0.0.1",
      port: Number(target.port),
      path: target.pathname + target.search,
      method: req.method,
      headers: { ...req.headers, host: target.host },
    },
    (response) => {
      res.writeHead(response.statusCode, response.headers);
      response.pipe(res);
    }
  );
  upstream.on("error", () => {
    if (!res.headersSent) res.writeHead(502);
    res.end();
  });
  req.pipe(upstream);
});

// Match production Nginx ordering: customer API requests go straight to the
// backend, never through Next's page/module canonicalization middleware.
// Next runs privately on 4321; the browser and SSR use this same-origin 4318
// gateway. A Next rewrite alone runs AFTER middleware and is not equivalent.
const gateway = http.createServer((req, res) => {
  const pathname = new URL(req.url, "http://127.0.0.1:4318").pathname;
  const upstream = http.request(
    {
      hostname: "127.0.0.1",
      port: pathname.startsWith("/api/v1/") ? 4319 : 4321,
      path: req.url,
      method: req.method,
      headers: {
        ...req.headers,
        host: "127.0.0.1:4318",
        "x-forwarded-host": "127.0.0.1:4318",
        "x-forwarded-proto": "http",
      },
    },
    (response) => {
      res.writeHead(response.statusCode, response.headers);
      response.pipe(res);
    }
  );
  upstream.on("error", () => {
    if (!res.headersSent) res.writeHead(502);
    res.end();
  });
  req.on("aborted", () => upstream.destroy());
  res.on("close", () => {
    if (!res.writableEnded) upstream.destroy();
  });
  req.pipe(upstream);
});
proxy.on("connect", (req, socket, head) => {
  const allowed = /^(?:127\.0\.0\.1|localhost):(4318|4319)$/.exec(req.url);
  if (!allowed) {
    blockedHosts.add(req.url.split(":")[0]);
    socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
    return;
  }
  // Playwright's Node API control client tunnels even local plain HTTP.
  // Keep CONNECT restricted to these exact loopback fixture ports too.
  const upstream = net.connect(Number(allowed[1]), "127.0.0.1", () => {
    socket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
    if (head.length) upstream.write(head);
    socket.pipe(upstream);
    upstream.pipe(socket);
  });
  upstream.on("error", () => socket.destroy());
  socket.on("error", () => upstream.destroy());
  socket.on("close", () => upstream.destroy());
});

try {
  await new Promise((resolve) => api.listen(4319, "127.0.0.1", resolve));
  await new Promise((resolve) => gateway.listen(4318, "127.0.0.1", resolve));
  await new Promise((resolve) => proxy.listen(4320, "127.0.0.1", resolve));
  const next = path.join(root, "node_modules/next/dist/bin/next");
  const production = ["production", "production-reuse"].includes(
    process.env.MILI_QA_MODE
  );
  if (
    process.env.MILI_QA_MODE === "production-reuse" &&
    !fs.existsSync(path.join(root, ".next-qa/BUILD_ID"))
  )
    throw new Error("No completed isolated fixture production build to reuse");
  // Reuse is opt-in only after the application source has been frozen. Tests
  // and loopback HTTP scenarios do not alter the compiled browser bundle.
  if (process.env.MILI_QA_MODE === "production") {
    const build = launch(next, ["build"]);
    if (Number(await complete(build)) !== 0)
      throw new Error("Fixture production build failed");
  }
  const server = launch(next, [
    production ? "start" : "dev",
    "-p",
    "4321",
    "-H",
    "127.0.0.1",
  ]);
  let ready = false;
  for (let i = 0; i < 120; i += 1) {
    if (server.exitCode !== null) throw new Error("Fixture Next server exited");
    try {
      const res = await fetch("http://127.0.0.1:4318/404", {
        signal: AbortSignal.timeout(1000),
      });
      ready = res.status === 404 || res.ok;
    } catch {
      /* compiling */
    }
    if (ready) break;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  if (!ready) throw new Error("Fixture Next server did not become ready");
  // Compile the shared home bundle before starting browser timing; this is
  // behavioral acceptance, not a production performance benchmark.
  const home = await fetch("http://127.0.0.1:4318/home?module=grocery", {
    signal: AbortSignal.timeout(180000),
  });
  if (!home.ok) throw new Error(`Fixture home failed: ${home.status}`);
  await home.arrayBuffer();
  const playwright = path.join(root, "node_modules/@playwright/test/cli.js");
  const test = launch(
    playwright,
    [
      "test",
      "--config=e2e/keepz-fixture.config.ts",
      "--workers=1",
      "--reporter=line,json",
      ...(process.env.MILI_QA_PROJECT
        ? ["--project", process.env.MILI_QA_PROJECT]
        : []),
      ...(process.env.MILI_QA_GREP ? ["--grep", process.env.MILI_QA_GREP] : []),
      `--output=${path.join(results, "playwright")}`,
    ],
    "inherit"
  );
  process.exitCode = Number(await complete(test)) || 0;
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  for (const child of children) {
    if (child.exitCode !== null) continue;
    if (process.platform === "win32") {
      try {
        execFileSync("taskkill", ["/pid", String(child.pid), "/t", "/f"], {
          stdio: "ignore",
          windowsHide: true,
        });
      } catch {
        /* exited */
      }
    } else child.kill("SIGTERM");
  }
  api.closeAllConnections();
  await new Promise((resolve) => api.close(resolve));
  gateway.closeAllConnections();
  await new Promise((resolve) => gateway.close(resolve));
  proxy.closeAllConnections();
  await new Promise((resolve) => proxy.close(resolve));
  fs.writeFileSync(
    path.join(results, "network-guard.json"),
    JSON.stringify(
      {
        allowed: ["127.0.0.1:4318", "127.0.0.1:4319"],
        blockedHosts: [...blockedHosts],
      },
      null,
      2
    )
  );
  fs.closeSync(log);
}
