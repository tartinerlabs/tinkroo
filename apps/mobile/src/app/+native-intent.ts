import { type Mode, setMode } from "@mobile/lib/mode";
import { handleURLCallback } from "@stripe/stripe-react-native";

/**
 * The tinkroo.com pages that open in the app, with the tab each one opens and
 * the mode that shows it. Orders and jobs also have a chat.
 */
const WEB_LINKS: Record<string, { tab: string; mode: Mode; chat?: true }> = {
  "/dashboard/orders": { tab: "/orders", mode: "shopping", chat: true },
  "/maker/jobs": { tab: "/jobs", mode: "maker", chat: true },
  "/maker/requests": { tab: "/requests", mode: "maker" },
};

/**
 * The app screen for a tinkroo.com page, e.g. "/dashboard/orders/TK-1041/chat"
 * opens "/orders/chat/TK-1041". Other pages of an order open the order, and
 * anything without an order number opens the list.
 */
function openWebLink(pathname: string) {
  const [, area, section, id = "", page] = pathname.split("/");
  const link = WEB_LINKS[`/${area}/${section}`];
  if (!link) return null;
  // Before the screen opens: a tab of the other mode sends people home.
  setMode(link.mode);
  if (!/^TK-\d+$/.test(id)) return link.tab;
  return page === "chat" && link.chat
    ? `${link.tab}/chat/${id}`
    : `${link.tab}/${id}`;
}

// Sharing to this app from another app opens "<scheme>://expo-sharing". Send it
// to the screen that saves the shared link. A bank check during payment comes
// back on "<scheme>://stripe-redirect": Stripe takes it and the screen stays.
// Links to tinkroo.com pages open the app's own screen for them. Every other
// link opens as usual.
export async function redirectSystemPath({ path }: { path: string }) {
  try {
    const { hostname, pathname } = new URL(path);
    if (hostname === "expo-sharing") return "/incoming-share";
    if (hostname === "stripe-redirect") {
      await handleURLCallback(path).catch(() => false);
      return null;
    }
    const screen = openWebLink(pathname);
    if (screen) return screen;
  } catch {
    // Not a full URL (e.g. "/home"): open it as it is.
  }
  return path;
}
