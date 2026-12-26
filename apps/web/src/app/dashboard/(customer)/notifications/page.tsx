import { Card, Skeleton } from "@heroui/react";
import {
  EmptyState,
  EmptyStateDescription,
  EmptyStateHeader,
  EmptyStateMedia,
  EmptyStateTitle,
} from "@heroui-pro/react";
import { listMyNotifications } from "@web/lib/data/orders/notifications";
import { Bell } from "lucide-react";
import type { Metadata } from "next";
import { io } from "next/cache";
import { Suspense } from "react";
import { NotificationList } from "./components/notification-list";

export const metadata: Metadata = { title: "Notifications" };

export default function NotificationsPage() {
  return (
    <div className="flex max-w-3xl flex-col gap-6 pt-6">
      <header className="flex flex-col gap-1">
        <h1 className="font-semibold text-2xl">Notifications</h1>
        <p className="text-muted text-sm">
          Updates on your orders: accepted, photos, ready to collect, and when
          you need to choose again.
        </p>
      </header>
      <Suspense fallback={<Skeleton className="h-64 rounded-2xl" />}>
        <Notifications />
      </Suspense>
    </div>
  );
}

async function Notifications() {
  const items = await listMyNotifications();
  if (items.length === 0) {
    return (
      <Card>
        <EmptyState size="lg">
          <EmptyStateHeader>
            <EmptyStateMedia variant="icon">
              <Bell />
            </EmptyStateMedia>
            <EmptyStateTitle>No notifications yet</EmptyStateTitle>
            <EmptyStateDescription>
              When a Maker accepts or your order is ready, it shows up here.
            </EmptyStateDescription>
          </EmptyStateHeader>
        </EmptyState>
      </Card>
    );
  }
  // Read after the data so the time is per request, not prerendered
  await io();
  return <NotificationList items={items} now={Date.now()} />;
}
