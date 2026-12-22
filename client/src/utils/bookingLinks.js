const DEFAULT_LINKS = {
  train: {
    provider: "IRCTC",
    url: "https://www.irctc.co.in/nget/train-search",
  },
  bus: {
    provider: "redBus",
    url: "https://www.redbus.in/",
  },
  cab: {
    provider: "Uber",
    url: "https://www.uber.com/in/en/ride/",
  },
};

const resolveLink = (configuredUrl, fallbackUrl) => {
  const candidate = configuredUrl || fallbackUrl;
  try {
    const url = new URL(candidate);
    if (url.protocol !== "https:" || url.username || url.password) {
      return { url: null, error: "Booking links must use HTTPS and cannot include credentials." };
    }
    return { url: url.toString(), error: "" };
  } catch {
    return { url: null, error: "The configured booking link is invalid." };
  }
};

export const createBookingLinks = (environment = {}) =>
  Object.entries(DEFAULT_LINKS).map(([type, defaults]) => {
    const resolved = resolveLink(
      environment[`VITE_${type.toUpperCase()}_BOOKING_URL`],
      defaults.url
    );
    return {
      type,
      provider: defaults.provider,
      ...resolved,
    };
  });

export const bookingLinks = createBookingLinks(import.meta.env || {});
