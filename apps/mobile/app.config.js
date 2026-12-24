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

export default ({ config }) => ({
  ...config,
  name: getAppName(),
  scheme: getScheme(),
  ios: {
    ...config.ios,
    bundleIdentifier: getUniqueIdentifier(),
    infoPlist: {
      ...config.ios?.infoPlist,
      NSLocationWhenInUseUsageDescription: `${brand.name} finds makers near you from your postal code. It doesn't use your location.`,
    },
  },
  android: {
    ...config.android,
    package: getUniqueIdentifier(),
    // Not in git. EAS provides the file through this variable, and local builds
    // use your own copy.
    googleServicesFile:
      process.env.GOOGLE_SERVICES_JSON ?? "./google-services.json",
  },
});
