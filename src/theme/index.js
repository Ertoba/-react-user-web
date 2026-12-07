import { createTheme as createMuiTheme } from "@mui/material/styles";
import { baseThemeOptions } from "./base-theme-options";
import { darkThemeOptions } from "./dark-theme-options";
import { lightThemeOptions } from "./light-theme-options";
export const createTheme = (config) => {
  let theme = createMuiTheme(
    baseThemeOptions,
    config.mode === "light" ? lightThemeOptions : darkThemeOptions,
    {
      direction: config.direction,
    }
  );

  // Variants define their own compact mobile/desktop sizes. MUI's generic
  // responsiveFontSizes() interpolates headings independently of these tokens.

  return theme;
};
