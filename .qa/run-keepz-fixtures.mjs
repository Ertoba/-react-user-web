// Isolated runtime acceptance for the real React components. No provider call,
// real user, order, SMS or production API is reachable from this runner.
import http from "node:http";
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { responseFor } from "./fixtures.mjs";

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
const api = http.createServer((req, res) => {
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
  if (url.pathname === "/fixture.svg") {
    res.setHeader("Content-Type", "image/svg+xml");
    return res.end(
      '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="320"><rect width="480" height="320" rx="24" fill="#e4f4eb"/><path d="M175 110h130v120H175z" fill="#039d55"/></svg>'
    );
  }
  let body;
  if (url.pathname === "/api/v1/customer/order-payment/recoverable")
    body = { recoverable: false };
  else if (url.pathname.includes("/customer/order-payment/"))
    body = { state: "unknown", payment_status: "unpaid" };
  else if (req.method !== "GET") {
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

try {
  await new Promise((resolve) => api.listen(4319, "127.0.0.1", resolve));
  const next = path.join(root, "node_modules/next/dist/bin/next");
  const server = launch(next, ["dev", "-p", "4318", "-H", "127.0.0.1"]);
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
  const home = await fetch("http://127.0.0.1:4318/home?module=grocery", { signal: AbortSignal.timeout(180000) });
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
  fs.closeSync(log);
}
