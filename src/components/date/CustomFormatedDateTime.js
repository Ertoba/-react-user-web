import React from "react";
import { useSelector } from "react-redux";
import { useTranslation } from "react-i18next";
import { formatLocalizedDate } from "helper-functions/localeFormatters.mjs";

const CustomFormatedDateTime = ({ date }) => {
  const { configData } = useSelector((state) => state.configData);
  const { i18n } = useTranslation();
  return formatLocalizedDate(date, i18n.resolvedLanguage ?? i18n.language, {
    includeTime: true,
    timeFormat: configData?.timeformat,
  });
};

export default CustomFormatedDateTime;
