import { useSelector } from "react-redux";
import { useTranslation } from "react-i18next";
import { formatLocalizedTime } from "helper-functions/localeFormatters.mjs";

const CustomTimeFormat = ({ time }) => {
  const { configData } = useSelector((state) => state.configData);
  const { i18n } = useTranslation();
  return formatLocalizedTime(
    time,
    i18n.resolvedLanguage ?? i18n.language,
    configData?.timeformat
  );
};

export default CustomTimeFormat;
