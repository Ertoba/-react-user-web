// CSS rem values deliberately follow the browser's default/user-selected root
// size. Do not set a pixel root size or disable text/viewport zoom to fit a UI.
export const miliUiTokens = Object.freeze({
  fontSize: Object.freeze({
    helper: "0.75rem",
    body: "0.875rem",
    product: "0.8125rem",
    button: "0.8125rem",
    input: "1rem",
    section: "1rem",
    sectionDesktop: "1.125rem",
    heading: "1.25rem",
    headingDesktop: "1.5rem",
    price: "1.125rem",
    priceDesktop: "1.25rem",
  }),
  control: Object.freeze({ mobile: "2.75rem", desktop: "2.5rem" }),
  radius: Object.freeze({ control: 8, card: 12 }),
  // Keep floating page controls below drawers, and drawers below dialogs.
  zIndex: Object.freeze({ appBar: 1100, drawer: 1200, modal: 1300, snackbar: 1400, tooltip: 1500 }),
});
