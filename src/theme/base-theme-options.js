import { miliBodyFontFamily, miliCapsFontFamily } from "./typography";
import { createTheme } from "@mui/material/styles";
import { miliUiTokens } from "./ui-tokens.mjs";

const headingFontFamily = miliCapsFontFamily;

export const baseThemeOptions = {
  breakpoints: {
    values: {
      xs: 0,
      sm: 750,
      md: 1000,
      lg: 1240,
      xl: 1920,
    },
  },

  components: {
    // Match the server on the first render, then apply the browser breakpoint.
    MuiUseMediaQuery: {
      defaultProps: {
        noSsr: false,
      },
    },

    MuiAvatar: {
      styleOverrides: {
        root: {
          fontSize: 14,
          fontWeight: 600,
          letterSpacing: 0,
        },
      },
    },

    MuiButton: {
      defaultProps: {
        disableElevation: true,
      },
      styleOverrides: {
        root: ({ theme }) => ({
          textTransform: "none",
          minWidth: 0,
          minHeight: miliUiTokens.control.mobile,
          maxWidth: "100%",
          height: "auto",
          whiteSpace: "normal",
          overflowWrap: "anywhere",
          lineHeight: 1.5,
          [theme.breakpoints.up("sm")]: {
            minHeight: miliUiTokens.control.desktop,
          },
        }),
        sizeSmall: {
          padding: "6px 16px",
        },
        sizeMedium: {
          padding: "8px 20px",
        },
        sizeLarge: {
          padding: "11px 24px",
        },
        textSizeSmall: {
          padding: "7px 12px",
        },
        textSizeMedium: {
          padding: "9px 16px",
        },
        textSizeLarge: {
          padding: "12px 16px",
        },
      },
    },

    MuiButtonBase: {
      defaultProps: {
        disableRipple: true,
      },
      styleOverrides: {
        root: ({ theme }) => ({
          "&.Mui-focusVisible": {
            outline: `2px solid ${theme.palette.primary.deep ?? theme.palette.primary.main}`,
            outlineOffset: 2,
          },
        }),
      },
    },

    MuiCardActions: {
      styleOverrides: {
        root: {
          padding: "16px 24px",
        },
      },
    },

    MuiCardContent: {
      styleOverrides: {
        root: {
          padding: "32px 24px",
          "&:last-child": {
            paddingBottom: "32px",
          },
        },
      },
    },

    MuiCardHeader: {
      defaultProps: {
        titleTypographyProps: {
          variant: "h6",
        },
        subheaderTypographyProps: {
          variant: "body2",
        },
      },
      styleOverrides: {
        root: {
          padding: "32px 24px",
        },
      },
    },

    MuiCheckbox: {
      defaultProps: {
        color: "primary",
      },
    },

    MuiChip: {
      styleOverrides: {
        root: {
          fontWeight: 500,
        },
      },
    },

    MuiCssBaseline: {
      styleOverrides: {
        "*": {
          boxSizing: "border-box",
        },
        html: {
          MozOsxFontSmoothing: "grayscale",
          WebkitFontSmoothing: "antialiased",
          display: "flex",
          flexDirection: "column",
          minHeight: "100%",
          width: "100%",
        },
        body: {
          display: "flex",
          flex: "1 1 auto",
          flexDirection: "column",
          minHeight: "100%",
          width: "100%",
        },
        "#__next": {
          display: "flex",
          flex: "1 1 auto",
          flexDirection: "column",
          height: "100%",
          width: "100%",
        },
        "#nprogress": {
          pointerEvents: "none",
        },
        "#nprogress .bar": {
          backgroundColor: "#5048E5",
          height: 3,
          left: 0,
          position: "fixed",
          top: 0,
          width: "100%",
          zIndex: 2000,
        },
      },
    },

    MuiIconButton: {
      styleOverrides: {
        root: ({ theme }) => ({
          borderRadius: 8,
          padding: 8,
          minWidth: miliUiTokens.control.mobile,
          minHeight: miliUiTokens.control.mobile,
          fontSize: "1.25rem",
          [theme.breakpoints.up("sm")]: {
            minWidth: miliUiTokens.control.desktop,
            minHeight: miliUiTokens.control.desktop,
            fontSize: "1.5rem",
          },
        }),
        sizeSmall: {
          padding: 4,
        },
      },
    },

    MuiLinearProgress: {
      styleOverrides: {
        root: {
          borderRadius: 3,
          overflow: "hidden",
        },
      },
    },

    MuiLink: {
      defaultProps: {
        underline: "hover",
      },
    },

    MuiListItemIcon: {
      styleOverrides: {
        root: {
          marginRight: "16px",
          "&.MuiListItemIcon-root": {
            minWidth: "unset",
          },
        },
      },
    },

    MuiOutlinedInput: {
      styleOverrides: {
        root: ({ theme }) => ({
          minWidth: 0,
          fontSize: miliUiTokens.fontSize.input,
          [theme.breakpoints.up("sm")]: {
            fontSize: miliUiTokens.fontSize.body,
          },
        }),
        input: {
          fontWeight: 500,
        },
      },
    },

    MuiTypography: {
      styleOverrides: {
        root: { minWidth: 0, overflowWrap: "break-word" },
      },
    },

    MuiTextField: {
      styleOverrides: { root: { minWidth: 0, maxWidth: "100%" } },
    },

    MuiTabs: {
      styleOverrides: { root: { minWidth: 0, maxWidth: "100%" } },
    },

    MuiDialog: {
      styleOverrides: {
        paper: ({ theme }) => ({
          minWidth: 0,
          margin: theme.spacing(1),
          maxWidth: "calc(100% - 16px)",
          maxHeight: "calc(100vh - 16px)",
          "@supports (height: 100dvh)": { maxHeight: "calc(100dvh - 16px)" },
          [theme.breakpoints.up("sm")]: { margin: theme.spacing(3) },
        }),
      },
    },

    MuiDrawer: {
      styleOverrides: {
        paper: {
          maxWidth: "100vw",
          maxHeight: "100vh",
          "@supports (height: 100dvh)": { maxHeight: "100dvh" },
        },
        paperAnchorBottom: { paddingBottom: "env(safe-area-inset-bottom, 0px)" },
      },
    },

    MuiPaper: {
      styleOverrides: {
        root: {
          backgroundImage: "none",
        },
      },
    },

    MuiRadio: {
      defaultProps: {
        color: "primary",
      },
    },

    MuiSwitch: {
      defaultProps: {
        color: "primary",
      },
    },

    MuiTab: {
      styleOverrides: {
        root: {
          fontSize: miliUiTokens.fontSize.body,
          fontWeight: 500,
          lineHeight: 1.71,
          minWidth: "auto",
          minHeight: miliUiTokens.control.mobile,
          maxWidth: "none",
          whiteSpace: "normal",
          overflowWrap: "anywhere",
          paddingLeft: 0,
          paddingRight: 0,
          textTransform: "none",
          "& + &": {
            marginLeft: 24,
          },
        },
      },
    },

    MuiTableCell: {
      styleOverrides: {
        root: {
          padding: "15px 16px",
        },
      },
    },

    MuiTableHead: {
      styleOverrides: {
        root: {
          borderBottom: "none",
          "& .MuiTableCell-root": {
            borderBottom: "none",
            fontSize: "12px",
            fontWeight: 600,
            lineHeight: 1,
            letterSpacing: 0.5,
            textTransform: "uppercase",
          },
          "& .MuiTableCell-paddingCheckbox": {
            paddingTop: 4,
            paddingBottom: 4,
          },
        },
      },
    },
  },

  direction: "ltr",

  shape: {
    borderRadius: miliUiTokens.radius.control,
  },

  typography: {
    fontFamily: miliBodyFontFamily,
    button: {
      fontFamily: miliBodyFontFamily,
      fontWeight: 700,
      fontSize: miliUiTokens.fontSize.button,
      lineHeight: 1.4,
      textTransform: "none",
    },

    body1: {
      fontSize: "0.875rem",
      fontWeight: 400,
      lineHeight: 1.5,
    },
    body2: {
      fontSize: "0.8125rem",
      fontWeight: 400,
      lineHeight: 1.5,
    },
    body3: {
      fontSize: miliUiTokens.fontSize.helper,
      fontWeight: 400,
      lineHeight: 1.5,
    },
    body4: {
      fontSize: miliUiTokens.fontSize.helper,
      fontWeight: 400,
      lineHeight: 1.5,
    },
    subtitle1: {
      fontSize: "1rem",
      fontWeight: 500,
      lineHeight: 1.4,
    },
    subtitle2: {
      fontSize: "0.875rem",
      fontWeight: 500,
      lineHeight: 1.4,
    },
    overline: {
      fontFamily: miliCapsFontFamily,
      fontSize: "0.75rem",
      fontWeight: 600,
      letterSpacing: "0.5px",
      lineHeight: 2.5,
      textTransform: "uppercase",
    },
    caption: {
      fontSize: "0.75rem",
      fontWeight: 400,
      lineHeight: 1.66,
    },
    h1: {
      fontFamily: headingFontFamily,
      textTransform: "uppercase",
      fontWeight: 700,
      fontSize: miliUiTokens.fontSize.heading,
      "@media (min-width:1000px)": { fontSize: miliUiTokens.fontSize.headingDesktop },
      lineHeight: 1.375,
    },
    h2: {
      fontFamily: headingFontFamily,
      textTransform: "uppercase",
      fontWeight: 700,
      fontSize: "1.125rem",
      "@media (min-width:1000px)": { fontSize: "1.375rem" },
      lineHeight: 1.375,
    },
    h3: {
      fontFamily: headingFontFamily,
      textTransform: "uppercase",
      fontWeight: 700,
      fontSize: "1.125rem",
      "@media (min-width:1000px)": { fontSize: "1.25rem" },
      lineHeight: 1.375,
    },
    h4: {
      fontFamily: headingFontFamily,
      textTransform: "uppercase",
      fontWeight: 700,
      fontSize: miliUiTokens.fontSize.section,
      "@media (min-width:1000px)": { fontSize: miliUiTokens.fontSize.sectionDesktop },
      lineHeight: 1.375,
    },
    h5: {
      fontFamily: miliBodyFontFamily,
      fontWeight: 600,
      fontSize: miliUiTokens.fontSize.section,
      "@media (min-width:1000px)": { fontSize: miliUiTokens.fontSize.sectionDesktop },
      lineHeight: 1.375,
    },
    h6: {
      fontFamily: miliBodyFontFamily,
      fontWeight: 600,
      fontSize: miliUiTokens.fontSize.section,
      "@media (min-width:1000px)": { fontSize: miliUiTokens.fontSize.sectionDesktop },
      lineHeight: 1.375,
    },
    h7: {
      fontFamily: miliBodyFontFamily,
      fontWeight: 600,
      fontSize: "1rem",
      lineHeight: 1.375,
    },
    h8: {
      fontFamily: miliBodyFontFamily,
      fontWeight: 600,
      fontSize: "0.75rem",
      lineHeight: 1.375,
    },
  },

  zIndex: miliUiTokens.zIndex,
};

// ✅ CREATE THE THEME
export const theme = createTheme(baseThemeOptions);
