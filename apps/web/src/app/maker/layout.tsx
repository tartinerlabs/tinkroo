import { AppShell } from "@web/components/app-shell";
import { NotificationsBell } from "@web/components/notifications-bell";
import { getCurrentUser, getOwnerNavCounts } from "@web/lib/data";
import { Suspense } from "react";

export default function MakerLayout({ children }: LayoutProps<"/maker">) {
  return (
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
  );
}

/** Open requests, or jobs accepted/printing/ready. Nothing when zero. */
async function NavCount({ which }: { which: "requests" | "activeJobs" }) {
  const count = (await getOwnerNavCounts())[which];
  return count > 0 ? count : null;
}
