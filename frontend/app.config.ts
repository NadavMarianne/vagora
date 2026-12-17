// Adds to app.json what differs between the real app and the test app (decision 0035).
//
// The test app is built with APP_VARIANT=test (the "test" profile in eas.json). It installs next
// to the real app under its own name and package, uses the development Firebase project (its
// google-services file) and backend, and gets its updates on the "test" channel. Code links
// keep opening the real app.
import type { ConfigContext, ExpoConfig } from "expo/config";

const test = process.env.APP_VARIANT === "test";

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: test ? "Vagora test" : (config.name ?? "Vagora"),
  slug: config.slug ?? "vagora",
  android: {
    ...config.android,
    package: test ? "com.vagora.app.test" : config.android?.package,
    // Firebase's settings for push notifications. Not secret: they ship inside the app.
    googleServicesFile: test ? "./google-services.test.json" : "./google-services.json",
    intentFilters: test ? [] : config.android?.intentFilters,
  },
});
