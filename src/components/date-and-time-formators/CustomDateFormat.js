import i18n from "language/i18n";
import { formatLocalizedDate } from "helper-functions/localeFormatters.mjs";

export const CustomDateFormat = (date) => {
  return formatLocalizedDate(date, i18n.resolvedLanguage ?? i18n.language);
};
