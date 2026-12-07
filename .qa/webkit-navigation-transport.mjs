// Diagnostic only, NOT an application acceptance waiver. No interception,
// framework, auth, credentials, cookies, provider or external URLs exist here.
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { webkit } from "@playwright/test";

if (!process.env.MILI_WORKSPACE)
  throw new Error("Load the MILI environment first");
const evidence = {
  engine: "webkit",
  node: process.version,
  requests: [],
  pageErrors: [],
  outcome: "incomplete",
};
let replacementStarted;
const started = new Promise((resolve) => {
  replacementStarted = resolve;
});
let release;
const server = http.createServer((req, res) => {
  evidence.requests.push(new URL(req.url, "http://fixture.invalid").pathname);
  if (req.url.startsWith("/api/")) {
    res.setHeader("Content-Type", "application/json");
    return res.end('{"ok":true}');
  }
  const respond = () =>
    res.end(
      "<!doctype html><title>Owned loopback fixture</title><body>Transport diagnostic only</body>"
    );
  if (req.url === "/replacement") {
    release = respond;
    replacementStarted();
  } else respond();
});
let browser;
try {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  browser = await webkit.launch();
  evidence.browserVersion = browser.version();
  const page = await browser.newPage();
  page.on("pageerror", (error) =>
    evidence.pageErrors.push({ name: error.name, message: error.message })
  );
  await page.goto(origin + "/initial");
  const old = await page.evaluateHandle(() => {
    const dom = [];
    window.addEventListener("error", (event) =>
      dom.push({ kind: "error", message: event.message })
    );
    window.addEventListener("unhandledrejection", (event) =>
      dom.push({ kind: "unhandledrejection", message: String(event.reason) })
    );
    return {
      dom,
      send: () =>
        Promise.all(
          [1, 2, 3].map(
            (id) =>
              new Promise((resolve) => {
                const xhr = new XMLHttpRequest();
                const events = [];
                for (const type of ["load", "error", "abort"])
                  xhr.addEventListener(type, () => events.push(type));
                xhr.addEventListener(
                  "loadend",
                  () => resolve({ id, status: xhr.status, events }),
                  { once: true }
                );
                xhr.open("GET", `/api/${id}`);
                xhr.send();
              })
          )
        ),
    };
  });
  const probe = page.waitForEvent("pageerror");
  await page.evaluate(() =>
    setTimeout(() => {
      throw new Error("mili-qa-observer-probe");
    }, 0)
  );
  await probe;
  evidence.observerProbe = {
    pageErrors: [...evidence.pageErrors],
    domErrors: await old.evaluate((value) => [...value.dom]),
  };
  assert.equal(evidence.observerProbe.pageErrors.length, 1);
  assert.equal(evidence.observerProbe.domErrors.length, 1);
  evidence.pageErrors.length = 0;
  await old.evaluate((value) => {
    value.dom.length = 0;
  });
  evidence.control = await old.evaluate((value) => value.send());
  assert(
    evidence.control.every(
      (row) => row.status === 200 && row.events.join() === "load"
    )
  );
  assert.equal(evidence.pageErrors.length, 0);
  const baseline = evidence.requests.length;
  const navigation = page.goto(origin + "/replacement");
  await started;
  evidence.replacement = await old.evaluate(async (value) => ({
    requests: await value.send(),
    domErrors: value.dom,
  }));
  release();
  assert.equal((await navigation).status(), 200);
  evidence.replacementIngress = evidence.requests.slice(baseline);
  const refused = evidence.replacement.requests.every(
    (row) => row.status === 0 && row.events.join() === "error"
  );
  const native =
    evidence.pageErrors.length === 3 &&
    evidence.pageErrors.every((row) =>
      row.message.endsWith("due to access control checks.")
    );
  const notSent = !evidence.replacementIngress.some((entry) =>
    entry.startsWith("/api/")
  );
  evidence.outcome =
    refused && native && notSent && evidence.replacement.domErrors.length === 0
      ? "native-teardown-diagnostic-reproduced"
      : "target-not-reproduced";
  // This is a record, not a PASS/waiver for the React matrix.
  console.log(evidence.outcome);
} finally {
  release?.();
  await browser?.close();
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  fs.writeFileSync(
    path.join(
      process.env.MILI_WORKSPACE,
      "build-workspace/qa/20261206-keepz-web/webkit-route-free-transport.json"
    ),
    JSON.stringify(evidence, null, 2),
    { mode: 0o600 }
  );
}
