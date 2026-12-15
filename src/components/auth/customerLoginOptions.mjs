const enabled = (value) => value === true || value === 1 || value === "1";

export function getCustomerLoginOptions(config) {
  const flags = config?.centralize_login;
  const providers = [...(config?.social_login ?? []), ...(config?.apple_login ?? [])];
  const social = enabled(flags?.social_login_status) && providers.some(
    (provider) =>
      ["google", "facebook", "apple"].includes(provider?.login_medium) &&
      provider.status === true &&
      flags[`${provider.login_medium}_login_status`] === 1,
  );

  return {
    password: enabled(flags?.manual_login_status),
    registration: enabled(flags?.web_registration_form_status ?? flags?.manual_login_status),
    otp: enabled(flags?.otp_login_status),
    social,
  };
}

export function resolveCustomerLoginView(requestedView, options) {
  if (options.otp && !options.password && !options.social && !options.registration) return "otp";
  if (requestedView === "password") {
    return options.password ? "password" : options.otp ? "otp" : "landing";
  }
  if (requestedView === "otp" && options.otp) return "otp";
  return "landing";
}

// The web form follows its own flag; older API responses fall back to Manual Login.
export function resolveCustomerAuthModal(requestedModal, options) {
  return requestedModal === "sign-up" && !options.registration
    ? "sign-in"
    : requestedModal;
}
