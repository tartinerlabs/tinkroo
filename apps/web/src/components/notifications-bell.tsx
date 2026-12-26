import { Badge, buttonVariants } from "@heroui/react";
import { listMyNotifications } from "@web/lib/data/orders/notifications";
import { Bell } from "lucide-react";
import Link from "next/link";

/** The bell in the top bar of both modes, with the unread count. */
export async function NotificationsBell() {
  const unread = (await listMyNotifications()).filter((n) => !n.read).length;
  return <BellLink unread={unread} />;
}

NotificationsBell.Fallback = function NotificationsBellFallback() {
  return <BellLink unread={0} />;
};

function BellLink({ unread }: { unread: number }) {
  const label =
    unread > 0 ? `Notifications, ${unread} unread` : "Notifications";
  return (
    <Badge.Anchor>
      <Link
        href="/dashboard/notifications"
        aria-label={label}
        className={buttonVariants({ variant: "ghost", isIconOnly: true })}
      >
        <Bell className="size-5" />
      </Link>
      {unread > 0 ? (
        <Badge color="danger" size="sm">
          <span className="tabular-nums">{unread}</span>
        </Badge>
      ) : null}
    </Badge.Anchor>
  );
}
