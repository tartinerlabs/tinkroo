import { handleURLCallback } from "@stripe/stripe-react-native";

// Sharing to this app from another app opens "<scheme>://expo-sharing". Send it
// to the screen that saves the shared link. A bank check during payment comes
// back on "<scheme>://stripe-redirect": Stripe takes it and the screen stays.
// Every other link opens as usual.
export async function redirectSystemPath({ path }: { path: string }) {
  try {
    const { hostname } = new URL(path);
    if (hostname === "expo-sharing") return "/incoming-share";
    if (hostname === "stripe-redirect") {
      await handleURLCallback(path).catch(() => false);
      return null;
    }
  } catch {
    // Not a full URL (e.g. "/home"): open it as it is.
  }
  return path;
}
