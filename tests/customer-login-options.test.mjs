import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import {
  getCustomerLoginOptions,
  resolveCustomerLoginView,
  resolveCustomerAuthModal,
} from "../src/components/auth/customerLoginOptions.mjs";

const read = (name) =>
  readFileSync(new URL(`../src/components/auth/${name}`, import.meta.url), "utf8");

const exports = {};
const element = (type, props, ...children) => ({ type, props, children });
runInNewContext(
  ts.transpileModule(read("AuthLanding.jsx"), {
    fileName: "AuthLanding.jsx",
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true, jsx: ts.JsxEmit.React },
  }).outputText,
  {
    exports,
    require(name) {
      if (name === "react") return { createElement: element };
      if (name === "@mui/material") {
        return Object.fromEntries(["Box", "Button", "Divider", "IconButton", "Stack", "Typography"].map((name) => [name, name]));
      }
      if (name === "@mui/material/styles") {
        return { useTheme: () => ({ palette: { primary: {}, neutral: {}, info: {} } }) };
      }
      if (name === "react-i18next") return { useTranslation: () => ({ t: (key) => key }), Trans: "Trans" };
      if (name.endsWith("Close")) return "Close";
      if (name.endsWith("SocialLogins")) return "SocialLogins";
      throw new Error(`Unexpected dependency: ${name}`);
    },
  },
);

const collect = (node) =>
  node && typeof node === "object" ? [node, ...node.children.flatMap(collect)] : [node];
const render = (configData) => collect(exports.default({
  configData,
  loginOptions: getCustomerLoginOptions(configData),
}));

test("OTP-only admin configuration renders only the OTP login method", () => {
  const config = {
    centralize_login: { manual_login_status: 0, otp_login_status: 1, social_login_status: 0 },
    social_login: [{ login_medium: "google", status: true }],
    apple_login: [{ login_medium: "apple", status: true }],
  };
  const view = render(config);
  assert.ok(view.includes("Login with OTP"));
  assert.ok(view.includes("Continue as Guest"));
  assert.ok(!view.includes("Login with Password"));
  assert.ok(!view.includes("Sign Up"));
  assert.ok(!view.includes("Continue With"));
  assert.ok(!view.some((node) => node?.type === "SocialLogins"));
});

test("password and social login render when enabled; disabled OTP stays hidden", () => {
  const view = render({
    centralize_login: { manual_login_status: "1", otp_login_status: 0, social_login_status: 1, google_login_status: 1 },
    social_login: [{ login_medium: "google", status: true }],
  });
  assert.ok(view.includes("Login with Password"));
  assert.ok(!view.includes("Login with OTP"));
  assert.ok(view.some((node) => node?.type === "SocialLogins"));
});

test("unloaded config does not flash login choices or force a password form", () => {
  const view = render(undefined);
  assert.ok(!view.includes("Login with Password"));
  assert.ok(!view.includes("Login with OTP"));
  assert.equal(resolveCustomerLoginView("password", getCustomerLoginOptions()), "landing");
});

test("an old password view request cannot override newer OTP-only flags", () => {
  const options = getCustomerLoginOptions({ centralize_login: { manual_login_status: 0, otp_login_status: 1 } });
  assert.equal(resolveCustomerLoginView("password", options), "otp");
  assert.equal(resolveCustomerLoginView("landing", options), "otp");
  const modal = read("AuthModal.jsx");
  assert.match(modal, /resolveCustomerLoginView\(internalView, loginOptions\)/);
  assert.match(modal, /forceStatus=\{loginView === "otp" \? "otp" : "manual"\}/);
  assert.match(modal, /if \(loginView === "landing"\)/);
});

test("stale signup requests are redirected to SMS while verified profile completion still works", () => {
  const otpOnly = getCustomerLoginOptions({ centralize_login: { otp_login_status: 1 } });
  assert.equal(resolveCustomerAuthModal("sign-up", otpOnly), "sign-in");
  assert.equal(resolveCustomerAuthModal("sign-up", getCustomerLoginOptions()), "sign-in");
  assert.equal(resolveCustomerAuthModal("user_info", otpOnly), "user_info");
  assert.equal(resolveCustomerAuthModal("sign-up", {registration: true}), "sign-up");
  assert.ok(render({centralize_login: {manual_login_status: 1}}).includes("Sign Up"));
});

test("explicit admin form toggle overrides manual login in either direction", () => {
  const off = {centralize_login: {manual_login_status: 1, otp_login_status: 1, web_registration_form_status: 0}};
  assert.ok(!render(off).includes("Sign Up"));
  assert.equal(resolveCustomerAuthModal("sign-up", getCustomerLoginOptions(off)), "sign-in");
  const on = {centralize_login: {manual_login_status: 0, otp_login_status: 1, web_registration_form_status: "1"}};
  const options = getCustomerLoginOptions(on);
  assert.ok(render(on).includes("Sign Up"));
  assert.equal(resolveCustomerLoginView("landing", options), "landing");
  assert.equal(resolveCustomerAuthModal("sign-up", options), "sign-up");
});
