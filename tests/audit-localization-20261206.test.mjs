import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import {
  calendarDateKey,
  formatDeliveryTime,
  formatLocalizedDate,
  formatLocalizedTime,
  resolveLocale,
} from "../src/helper-functions/localeFormatters.mjs";
import { resultDisplayState } from "../src/helper-functions/resultDisplayState.mjs";

const dictionary = (language) => {
  const source = readFileSync(
    new URL(`../src/language/${language}.js`, import.meta.url),
    "utf8"
  );
  const name = { ka: "georgian", en: "english", ru: "russian" }[language];
  return runInNewContext(`${source.replace("export const", "const")}\n${name}`);
};

const keys = [
  "Pick Locations",
  "Search for",
  "Todays Deals",
  "Grab The Offer Before End The Time.",
  "TRENDING NOW",
  "Watch trending items and shop instantly",
  "Trending Items",
  "Favourite",
  "Search...",
  "Price Low To High",
  "Price High To Low",
  "Only Rate 5",
  "4+ Rating",
  "3+ Rating",
  "2+ Rating",
  "Sec",
  "Min",
  "Days",
  "No results found",
  "Login With OTP",
  "Login with OTP",
  "Login with Password",
  "Use your registered phone number to get OTP",
  "We’ve sent a verification code to {{contact}}",
  "{{count}} sec",
  "Continue With",
  "OR",
  "Continue as Guest",
  "New to MILI?",
  "New to {{name}}?",
  "Running",
  "Failed",
  "Details",
  "Re-order",
  "Order Date:",
  "By continuing, you agree to our <terms>Terms & Conditions</terms> and <privacy>Privacy Policy</privacy>.",
  "Items Total",
  "Item Discount",
  "If Any Items Is Not Available",
  "Frequently Bought Together",
  "Est. Delivery Time",
  "Valid from",
  "Minimum order",
  "View Cart List",
  "Your Last Orders",
  "Search from here",
  "Most Popular",
  "Available Coupons",
  "Add Coupon",
  "Have a Coupon?",
  "Enter your coupon code",
  "Promo Coupon",
  "Unable to load results. Please try again.",
  "Picked Up",
  "Refund Requested",
  "On The Way",
  "Partially Paid",
];

test("audited static labels exist in ka/en/ru and preserve interpolation and legal links", () => {
  const placeholders = (value) =>
    [...value.matchAll(/\{\{\s*([^}]+?)\s*\}\}/g)].map((m) => m[1]).sort();
  for (const language of ["ka", "en", "ru"]) {
    const map = dictionary(language);
    for (const key of keys) {
      assert.ok(map[key]?.trim(), `${language}: ${key}`);
      assert.deepEqual(
        placeholders(map[key]),
        placeholders(key),
        `${language}: ${key}`
      );
      if (language !== "en" && !["OR"].includes(key))
        assert.notEqual(map[key], key, `${language}: ${key}`);
    }
    assert.match(
      map[keys.find((key) => key.includes("<terms>"))],
      /<terms>.+<\/terms>.+<privacy>.+<\/privacy>/
    );
  }
});

test("Georgian voucher terminology has no remaining coupon transliterations", () => {
  for (const [key, value] of Object.entries(dictionary("ka"))) {
    if (/coupon/i.test(key)) assert.doesNotMatch(value, /კუპონ/, key);
  }
});

test("localized dates preserve calendar-only and SQL wall clock on all browsers", () => {
  assert.equal(resolveLocale("ka-GE"), "ka-GE");
  assert.equal(resolveLocale("ru"), "ru-RU");
  assert.equal(calendarDateKey("2026-12-06"), "2026-12-06");
  assert.equal(calendarDateKey("2026-12-06 00:01:00"), "2026-12-06");
  assert.match(
    formatLocalizedDate("2026-12-06 18:04:00", "ka", { includeTime: true }),
    /18:04/
  );
  assert.match(formatLocalizedDate("2026-12-06", "ka"), /დეკ/);
  assert.match(formatLocalizedDate("2026-12-06", "ru"), /дек/);
  assert.match(formatLocalizedDate("2026-12-06", "en"), /Dec/);
});

test("zoned instants retain their real day and explicit timezone choice", () => {
  const instant = "2026-12-06T22:30:00Z";
  assert.equal(calendarDateKey(instant, { timeZone: "UTC" }), "2026-12-06");
  assert.equal(
    calendarDateKey(instant, { timeZone: "Asia/Tbilisi" }),
    "2026-12-07"
  );
  assert.equal(
    calendarDateKey("2026-12-07T02:30:00+04:00", { timeZone: "UTC" }),
    "2026-12-06"
  );
  assert.match(
    formatLocalizedDate(instant, "ka", {
      includeTime: true,
      timeZone: "Asia/Tbilisi",
    }),
    /02:30/
  );
});

test("invalid, absent and ambiguous dates never fabricate a current date", () => {
  for (const value of [
    undefined,
    null,
    "",
    "not a date",
    "2026-02-30",
    "2026-13-01",
    "2026-01-01 25:00:00",
    "06/12/2026",
  ]) {
    assert.equal(formatLocalizedDate(value, "ka"), "", String(value));
    assert.equal(calendarDateKey(value), "", String(value));
  }
  assert.equal(formatLocalizedTime("25:20", "ka"), "");
  assert.equal(formatLocalizedTime("18:04:00", "ka"), "18:04");
});

test("delivery ranges localize units without mutating provider-defined text", () => {
  assert.equal(formatDeliveryTime("10-30 min", "ka"), "10–30 წთ");
  assert.equal(formatDeliveryTime("1 - 2 hours", "ru"), "1–2 ч");
  assert.equal(formatDeliveryTime("2 days", "ka"), "2 დღე");
  assert.equal(formatDeliveryTime("10-30 min", "en"), "10–30 min");
  assert.equal(
    formatDeliveryTime("Tomorrow after noon", "ka"),
    "Tomorrow after noon"
  );
});

test("loading and failed catalogue reads never masquerade as empty successes", () => {
  assert.equal(
    resultDisplayState({ isLoading: true, isError: true, count: 0 }),
    "loading"
  );
  assert.equal(
    resultDisplayState({ isLoading: false, isError: true, count: 0 }),
    "error"
  );
  assert.equal(
    resultDisplayState({ isLoading: false, isError: false, count: 0 }),
    "empty"
  );
  assert.equal(
    resultDisplayState({ isLoading: false, isError: false, count: 3 }),
    "ready"
  );
  for (const name of [
    "SectionPageContent.js",
    "SectionPageLayout.js",
    "TabbedSectionResult.js",
  ]) {
    const source = readFileSync(
      new URL(`../src/components/home/section-page/${name}`, import.meta.url),
      "utf8"
    );
    assert.match(source, /ResultLoadBoundary/);
    assert.match(source, /itemsError/);
    assert.match(source, /storesError/);
  }
  const source = readFileSync(
    new URL(
      "../src/components/home/section-page/SectionPageContent.js",
      import.meta.url
    ),
    "utf8"
  );
  assert.doesNotMatch(source, /filters\.selectedRatings|filters\.priceRange/);
  assert.match(source, /\.\.\.appliedFilters/);
});
