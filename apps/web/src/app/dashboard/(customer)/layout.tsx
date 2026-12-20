import { AppShell } from "@web/components/app-shell";
import { NotificationsBell } from "@web/components/notifications-bell";
import {
  getCurrentUser,
  getCustomerItems,
  getOnboarding,
  getOwnerNavCounts,
} from "@web/lib/data";
import { Suspense } from "react";
import { CartCount, CustomerStoreProvider } from "./components/customer-store";

export default function CustomerLayout({
  children,
}: LayoutProps<"/dashboard">) {
  return (
    <CustomerStoreProvider items={getCustomerItems()}>
      <AppShell
        side="customer"
        user={getCurrentUser()}
        maker={getMakerState()}
        chips={{ "/dashboard/cart": <CartCount /> }}
        headerEnd={
          <Suspense fallback={<NotificationsBell.Fallback />}>
            <NotificationsBell />
          </Suspense>
        }
      >
        {children}
      </AppShell>
    </CustomerStoreProvider>
  );
}

/** A Maker sees "Switch to Maker" with the requests waiting there. */
async function getMakerState() {
  const onboarding = await getOnboarding();
  const isMaker = onboarding.canGoLive || onboarding.acceptingJobs;
  const waiting = isMaker ? (await getOwnerNavCounts()).requests : 0;
  return { isMaker, waiting };
}
