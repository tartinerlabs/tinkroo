import { AppShell } from "@web/components/app-shell";
import { DeviceTheme } from "@web/components/device-theme";
import { NotificationsBell } from "@web/components/notifications-bell";
import { getOwnerNavCounts } from "@web/lib/data/orders/jobs";
import { getCurrentUser } from "@web/lib/data/session";
import { Suspense } from "react";

export default function MakerLayout({ children }: LayoutProps<"/maker">) {
  return (
    <DeviceTheme>
      <AppShell
        side="owner"
        user={getCurrentUser()}
        maker={Promise.resolve({ isMaker: true, waiting: 0 })}
        headerEnd={
          <Suspense fallback={<NotificationsBell.Fallback />}>
            <NotificationsBell />
          </Suspense>
        }
        chips={{
          "/maker/requests": (
            <Suspense fallback={null}>
              <NavCount which="requests" />
            </Suspense>
          ),
          "/maker/jobs": (
            <Suspense fallback={null}>
              <NavCount which="activeJobs" />
            </Suspense>
          ),
        }}
      >
        {children}
      </AppShell>
    </DeviceTheme>
  );
}

/** Open requests, or jobs accepted/printing/ready. Nothing when zero. */
async function NavCount({ which }: { which: "requests" | "activeJobs" }) {
  const count = (await getOwnerNavCounts())[which];
  return count > 0 ? count : null;
}
