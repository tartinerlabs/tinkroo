import { AppShell } from "@web/components/app-shell";
import { DeviceTheme } from "@web/components/device-theme";
import { NotificationsBell } from "@web/components/notifications-bell";
import { getCustomerItems } from "@web/lib/data/customer/items";
import { getOnboarding } from "@web/lib/data/maker/setup";
import { getOwnerNavCounts } from "@web/lib/data/orders/jobs";
import { getCurrentUser } from "@web/lib/data/session";
import { getOrderingSettings } from "@web/lib/data/settings/ordering";
import { Suspense } from "react";
import { CartCount, CustomerStoreProvider } from "./components/customer-store";

export default function CustomerLayout({
  children,
}: LayoutProps<"/dashboard">) {
  // Logged out, Saved and the cart stay in this browser until login.
  const user = getCurrentUser();
  return (
    <DeviceTheme>
      <CustomerStoreProvider
        items={user.then((u) => (u ? getCustomerItems() : null))}
        usual={user.then((u) => (u ? getOrderingSettings() : null))}
      >
        <AppShell
          side="customer"
          user={user}
          maker={user.then((u) =>
            u ? getMakerState() : { isMaker: false, waiting: 0 },
          )}
          chips={{ "/dashboard/cart": <CartCount /> }}
          headerEnd={
            <Suspense fallback={<NotificationsBell.Fallback />}>
              <Bell />
            </Suspense>
          }
        >
          {children}
        </AppShell>
      </CustomerStoreProvider>
    </DeviceTheme>
  );
}

/** Notifications need an account, so there's no bell logged out. */
async function Bell() {
  return (await getCurrentUser()) ? <NotificationsBell /> : null;
}

/** A Maker sees "Switch to Maker" with the requests waiting there. */
async function getMakerState() {
  const onboarding = await getOnboarding();
  const isMaker = onboarding.canGoLive || onboarding.acceptingJobs;
  const waiting = isMaker ? (await getOwnerNavCounts()).requests : 0;
  return { isMaker, waiting };
}
