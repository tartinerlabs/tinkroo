import brand from "@tinkroo/brand";

const IS_DEV = process.env.APP_VARIANT === "development";
const IS_PREVIEW = process.env.APP_VARIANT === "preview";

const getUniqueIdentifier = () => {
  if (IS_DEV) {
    return "com.tinkroo.mobile.dev";
  }

  if (IS_PREVIEW) {
    return "com.tinkroo.mobile.preview";
  }

  return "com.tinkroo.mobile";
};

// Each build gets its own scheme, so sharing to this app from another one (and
// login redirects) open the build that was shared to, not another one.
const getScheme = () => {
  if (IS_DEV) {
    return "tinkroo-dev";
  }

  if (IS_PREVIEW) {
    return "tinkroo-preview";
  }

  return "tinkroo";
};

const getAppName = () => {
  if (IS_DEV) {
    return `${brand.name} (Dev)`;
  }

  if (IS_PREVIEW) {
    return `${brand.name} (Preview)`;
  }

  return brand.name;
};

// tinkroo.com pages that open in the app, as in +native-intent.ts. Android can't
// leave out pages under a prefix, so each one ends in "/" and stays narrow.
// Development builds don't take these links: they use other data.
const WEB_HOST = "tinkroo.com";
const WEB_PATHS = ["/dashboard/orders/", "/maker/jobs/", "/maker/requests/"];

// Undefined, not empty: even an empty list needs Apple's permission to sign.
const getAssociatedDomains = () =>
  IS_DEV ? undefined : [`applinks:${WEB_HOST}`];

const getIntentFilters = () =>
  IS_DEV
    ? []
    : [
        {
          action: "VIEW",
          autoVerify: true,
          data: WEB_PATHS.map((pathPrefix) => ({
            scheme: "https",
            host: WEB_HOST,
            pathPrefix,
          })),
          category: ["BROWSABLE", "DEFAULT"],
        },
      ];

export default ({ config }) => ({
  ...config,
  name: getAppName(),
  scheme: getScheme(),
  ios: {
    ...config.ios,
    bundleIdentifier: getUniqueIdentifier(),
    associatedDomains: getAssociatedDomains(),
    infoPlist: {
      ...config.ios?.infoPlist,
      NSLocationWhenInUseUsageDescription: `${brand.name} finds makers near you from your postal code. It doesn't use your location.`,
    },
  },
  android: {
    ...config.android,
    package: getUniqueIdentifier(),
    intentFilters: getIntentFilters(),
    // Not in git. EAS provides the file through this variable, and local builds
    // use your own copy.
    googleServicesFile:
      process.env.GOOGLE_SERVICES_JSON ?? "./google-services.json",
  },
});
