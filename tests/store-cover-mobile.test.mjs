import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = readFileSync(
  new URL("../src/components/store-details/Top-2.js", import.meta.url),
  "utf8"
);
const style = vm.runInNewContext(
  "(" + /const storeHeroImageSx = (\{[\s\S]*?\n\});/.exec(source)[1] + ")"
);
const hero = source.slice(source.indexOf("const renderBanner = ()"), source.indexOf("// Same underlying coupons"));

test("compact hero retains the entire picture and leaves room for rounded corners", () => {
  assert.equal(style["& img"].objectFit.xs, "contain");
  assert.ok(style.p.xs > 0);
  assert.equal(style.boxSizing, "border-box");
});

test("desktop keeps its existing cover fit and no inset", () => {
  assert.equal(style["& img"].objectFit.md, "cover");
  assert.equal(style.p.md, 0);
});

test("both the store cover and slider use the scoped hero style", () => {
  assert.match(hero, /src=\{banner\?\.image_full_url\}[\s\S]*?sx=\{storeHeroImageSx\}/);
  assert.match(hero, /src=\{bannerCover\}[\s\S]*?sx=\{storeHeroImageSx\}/);
});
