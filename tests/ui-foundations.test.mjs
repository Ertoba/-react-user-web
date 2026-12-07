import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { miliUiTokens } from "../src/theme/ui-tokens.mjs";

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// Dependency-free option contract checks, not browser/rendering certification.
// Next's extensionless imports are injected; the factory is unused by these
// assertions except for the module's legacy convenience export.
const optionsSource = source("src/theme/base-theme-options.js")
  .replace(/^import .*;\r?\n/gm, "")
  .replaceAll("export const ", "const ");
const options = vm.runInNewContext(`${optionsSource}\nbaseThemeOptions;`, {
  createTheme: (value) => value,
  miliUiTokens,
  miliBodyFontFamily: '"Noto Sans Georgian", "MILI Cyrillic", system-ui, sans-serif',
  miliCapsFontFamily: '"Noto Sans Georgian", "MILI Cyrillic", system-ui, sans-serif',
});
const theme = {
  ...options,
  palette: { primary: { main: "#039D55", deep: "#026034" } },
  breakpoints: { up: (key) => `@media (min-width:${options.breakpoints.values[key]}px)` },
  spacing: (value) => `${value * 8}px`,
};

test("compact typography uses scalable rem values and readable helper variants", () => {
  assert.equal(theme.typography.h1.fontSize, "1.25rem");
  assert.equal(theme.typography.h1["@media (min-width:1000px)"].fontSize, "1.5rem");
  for (const variant of ["body1", "body2", "body3", "body4", "caption", "button"]) {
    assert(theme.typography[variant].fontSize.endsWith("rem"), variant);
    assert(parseFloat(theme.typography[variant].fontSize) >= 0.75, variant);
    assert(theme.typography[variant].lineHeight >= 1.4, variant);
  }
  assert(theme.typography.fontFamily.includes("Noto Sans Georgian"));
});

test("touch actions can grow with multi-line labels and expose keyboard focus", () => {
  const button = options.components.MuiButton.styleOverrides.root({ theme });
  assert.equal(button.minHeight, "2.75rem");
  assert.equal(button.height, "auto");
  assert.equal(button.whiteSpace, "normal");
  assert.equal(button.maxWidth, "100%");
  const icon = options.components.MuiIconButton.styleOverrides.root({ theme });
  assert.equal(icon.minHeight, "2.75rem");
  assert.equal(icon.minWidth, "2.75rem");
  const focus = options.components.MuiButtonBase.styleOverrides.root({ theme });
  assert(focus["&.Mui-focusVisible"].outline);
});

test("drawers and dialogs stay above page chrome and inside dynamic viewports", () => {
  assert(theme.zIndex.appBar < theme.zIndex.drawer);
  assert(theme.zIndex.drawer < theme.zIndex.modal);
  const dialog = options.components.MuiDialog.styleOverrides.paper({ theme });
  assert(dialog["@supports (height: 100dvh)"].maxHeight.includes("100dvh"));
  assert.equal(options.components.MuiDrawer.styleOverrides.paper.maxWidth, "100vw");
  assert(options.components.MuiDrawer.styleOverrides.paperAnchorBottom.paddingBottom.includes("safe-area-inset-bottom"));
});

test("global CSS does not conceal page reflow and retains scalable iOS input text", () => {
  const css = source("src/styles/globals.css");
  assert(!/overflow-x:\s*(hidden|clip)/.test(css));
  assert(css.includes("font-size: max(1rem, 16px)"));
  assert(!/text-size-adjust:\s*none|zoom:\s*|html\s*\{[^}]*font-size:\s*\d+px/.test(css));
});

test("order price and CTA occupy distinct narrow-screen grid rows", () => {
  const card = source("src/components/my-orders/NewOrderCard.js");
  assert(card.includes('xs: `"col1" "col2" "col3" "col4"`'));
  assert(card.includes('xs: "minmax(0, 1fr)"'));
  assert(!card.includes('width: "162px"'));
  assert(!card.includes('height: "36px"'));
  assert(card.includes('overflowWrap: "anywhere"'));
  const tabs = source("src/components/user-information/ProfileOrdersList.js");
  assert(tabs.includes("aria-pressed={isActive}"));
  assert(tabs.includes('flexWrap="wrap"'));
  assert(tabs.includes("i18n.resolvedLanguage"));
});

test("coupon amounts are grouped and internal default is not displayed", () => {
  const coupon = source("src/components/coupons/Coupon.js");
  assert(coupon.includes("`${coupon?.discount}%`"));
  assert(!coupon.includes("{coupon?.coupon_type}"));
  assert(!coupon.includes('width="220px"'));
  assert(!coupon.includes('fontSize="10px"'));
  assert(coupon.includes('direction={{ xs: "column", sm: "row" }}'));
  assert(coupon.includes("coupon?.min_purchase"));
  assert(coupon.includes("coupon?.max_discount"));
  assert(coupon.includes("<CouponButtonComponent"));
});

test("trending section uses the shared rem tokens without a private theme shape", () => {
  const trending = source("src/components/home/module-wise-components/ecommerce/TrendingItemsSection.js");
  assert(trending.includes('import { miliUiTokens } from "theme/ui-tokens.mjs"'));
  assert(trending.includes("xs: miliUiTokens.fontSize.section"));
  assert(trending.includes("sm: miliUiTokens.fontSize.sectionDesktop"));
  assert(!trending.includes('xs: "20px"'));
  assert(!trending.includes("theme.mili"));
});
