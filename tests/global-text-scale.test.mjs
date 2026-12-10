import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { compile, middleware, prefixer, serialize, stringify } from "stylis";
import rtlModule from "stylis-plugin-rtl";
import { scaleTextSize, scaleTextSizeInEmotion } from "../src/theme/scale-text-size.mjs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const css = `
  .heading {font-size: 24px; width: 20rem; line-height: 1.4; display: flex;}
  .heading .relative {font-size: 80%;}
  .heading .small {font-size: .875rem !important;}
  @media(min-width:900px) { .heading {font-size: 2rem;} }
`;

test("global Emotion styling scales explicit text lengths and not box geometry", () => {
  const result = serialize(compile(css), middleware([scaleTextSizeInEmotion, prefixer, stringify]));
  assert.match(result, /font-size:calc\(24px \* var\(--mili-text-scale, 0.88\)\);/);
  assert.match(result, /font-size:calc\(2rem \* var\(--mili-text-scale, 0.88\)\);/);
  assert.match(result, /font-size:calc\(\.875rem \* var\(--mili-text-scale, 0.88\)\)\s*!important;/);
  assert.match(result, /font-size:80%;/);
  assert.match(result, /width:20rem;line-height:1.4;/);
  assert.match(result, /display:-webkit-box;/);
});

test("RTL still flips directional CSS and scales font sizes", () => {
  const result = serialize(compile(".notice{margin-left:8px;font-size:20px;}"), middleware([
    scaleTextSizeInEmotion, rtlModule.default ?? rtlModule, stringify,
  ]));
  assert.match(result, /margin-right:8px/);
  assert.match(result, /font-size:calc\(20px \* var\(--mili-text-scale, 0.88\)\)/);
});

test("text scaling does not compound inherited or already-scaled sizes", () => {
  for (const value of ["1.2em", "80%", "inherit", "smaller", "0", "max(1rem, 16px)"]) {
    assert.equal(scaleTextSize(value), value);
  }
  assert.equal(scaleTextSize(20), "calc(20px * var(--mili-text-scale, 0.88))");
  assert.equal(scaleTextSize(scaleTextSize(20)), scaleTextSize(20));
});

test("the app uses the scaler in both Emotion caches and preserves mobile input sizing", () => {
  const css = read("src/styles/globals.css");
  assert.match(css, /--mili-text-scale:\s*0\.88/);
  assert.match(css, /svg, \.fi,[^{]+\{\s*--mili-text-scale:\s*1/);
  assert.match(css, /font-size:\s*max\(1rem, 16px\) !important/);
  assert.match(read("src/utils/create-emotion-cache.js"), /stylisPlugins: \[scaleTextSizeInEmotion, prefixer\]/);
  assert.match(read("src/components/rtl/index.js"), /stylisPlugins: \[scaleTextSizeInEmotion, stylisRTLPlugin\]/);
  assert.match(read("pages/_document.js"), /const cache = createEmotionCache\(\);/);
  assert.match(read("pages/_app.js"), /clientSideEmotionCache = createEmotionCache\(\);/);
});
