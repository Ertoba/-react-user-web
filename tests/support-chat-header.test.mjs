import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { georgian } from "../src/language/ka.js";

const source = readFileSync(
  new URL("../src/components/chat/ConversationInfoTop.js", import.meta.url),
  "utf8",
);
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true, jsx: ts.JsxEmit.React },
  fileName: "ConversationInfoTop.jsx",
}).outputText;
const exports = {};
const element = (type, props, ...children) => ({ type, props, children });
runInNewContext(code, {
  exports,
  require(name) {
    if (name === "react") return { createElement: element };
    if (name === "react-i18next") return { useTranslation: () => ({ t: (key) => georgian[key] ?? key }) };
    if (name === "@mui/material") return { Avatar: "Avatar", IconButton: "IconButton", Stack: "Stack", Typography: "Typography" };
    if (name === "./Chat.style") return { ChatUserTop: "ChatUserTop" };
    if (name.startsWith("@mui/icons-material/")) return name.split("/").at(-1);
    throw new Error(`Unexpected dependency: ${name}`);
  },
});
const collect = (node) =>
  node && typeof node === "object" ? [node, ...node.children.flatMap(collect)] : [node];
const render = (options) => collect(exports.default({
  mdUp: false,
  adminUser: "მილი",
  userImage: "/mili-logo.svg",
  theme: { palette: { neutral: { 1000: "#000" } } },
  ...options,
}));

test("mobile support header uses the headset avatar and Georgian operator label", () => {
  const header = render({ receiverType: "admin" });
  assert.ok(header.includes("ოპერატორი"));
  assert.ok(header.includes("მილი"));
  assert.ok(!header.includes("admin"));
  assert.ok(header.some((node) => node?.type === "SupportAgentOutlined"));
  assert.equal(header.find((node) => node?.type === "Avatar").props.src, undefined);
});

test("non-support chat preserves the courier name and photo", () => {
  const header = render({ receiverType: "delivery_man", deliveryman_name: "კურიერი", userImage: "/courier.png" });
  assert.ok(header.includes("კურიერი"));
  assert.ok(!header.includes("ოპერატორი"));
  assert.ok(!header.some((node) => node?.type === "SupportAgentOutlined"));
  assert.equal(header.find((node) => node?.type === "Avatar").props.src, "/courier.png");
});
