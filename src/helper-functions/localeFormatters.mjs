const LOCALES = { ka: "ka-GE", ru: "ru-RU", en: "en-GB" };

export const resolveLocale = (language = "en") =>
  LOCALES[String(language).toLowerCase().split(/[-_]/)[0]] ?? LOCALES.en;

// SQL timestamps have no offset: preserve their wall-clock fields instead of
// letting Safari/Date.parse guess UTC or the machine's timezone. Zoned ISO
// timestamps stay real instants; callers may supply an agreed business timezone.
const parsedDate = (value) => {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime())
      ? null
      : { date: value, wallClock: false };
  }
  if (typeof value !== "string") return null;
  const match = value
    .trim()
    .match(
      /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(\.\d{1,6})?)?(Z|[+-]\d{2}:?\d{2})?)?$/i
    );
  if (!match) return null;
  const [, y, m, d, hh = "00", mm = "00", ss = "00", fraction = "", zone] =
    match;
  const fields = [y, m, d, hh, mm, ss].map(Number);
  const [year, month, day, hour, minute, second] = fields;
  const check = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  if (
    year < 100 ||
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  )
    return null;
  if (!zone) return { date: check, wallClock: true };
  const iso = `${y}-${m}-${d}T${hh}:${mm}:${ss}${
    fraction ? fraction.slice(0, 4) : ""
  }${zone}`;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : { date, wallClock: false };
};

export const formatLocalizedDate = (value, language, options = {}) => {
  const parsed = parsedDate(value);
  if (!parsed) return "";
  const {
    includeTime = false,
    timeFormat = "24",
    timeZone,
    ...dateOptions
  } = options;
  const settings = {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...dateOptions,
  };
  if (includeTime)
    Object.assign(settings, {
      hour: "2-digit",
      minute: "2-digit",
      hour12: String(timeFormat) === "12",
    });
  if (parsed.wallClock) settings.timeZone = "UTC";
  else if (timeZone) settings.timeZone = timeZone;
  return new Intl.DateTimeFormat(resolveLocale(language), settings).format(
    parsed.date
  );
};

export const formatLocalizedTime = (value, language, timeFormat = "24") => {
  if (typeof value !== "string" || !/^\d{2}:\d{2}(?::\d{2})?$/.test(value))
    return "";
  const parsed = parsedDate(`2000-01-01 ${value}`);
  if (!parsed) return "";
  return new Intl.DateTimeFormat(resolveLocale(language), {
    hour: "2-digit",
    minute: "2-digit",
    hour12: String(timeFormat) === "12",
    timeZone: "UTC",
  }).format(parsed.date);
};

export const calendarDateKey = (value, { timeZone } = {}) => {
  const parsed = parsedDate(value);
  if (!parsed) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    ...(parsed.wallClock ? { timeZone: "UTC" } : timeZone ? { timeZone } : {}),
  }).formatToParts(parsed.date);
  const field = (type) => parts.find((part) => part.type === type)?.value;
  return `${field("year")}-${field("month")}-${field("day")}`;
};

export const formatDeliveryTime = (value, language) => {
  if (typeof value !== "string") return value ?? "";
  const match = value
    .trim()
    .match(
      /^(\d+(?:[.,]\d+)?)\s*(?:[-–]\s*(\d+(?:[.,]\d+)?))?\s*(min(?:ute)?s?|hours?|hrs?|days?)$/i
    );
  if (!match) return value; // Unknown/provider-authored text is not translated.
  const locale = resolveLocale(language).slice(0, 2);
  const unit = /^min/i.test(match[3])
    ? "minute"
    : /^(hour|hr)/i.test(match[3])
    ? "hour"
    : "day";
  const units = {
    ka: { minute: "წთ", hour: "სთ", day: "დღე" },
    ru: { minute: "мин", hour: "ч", day: "дн." },
    en: { minute: "min", hour: "hr", day: "days" },
  };
  return `${match[1]}${match[2] ? `–${match[2]}` : ""} ${units[locale][unit]}`;
};
