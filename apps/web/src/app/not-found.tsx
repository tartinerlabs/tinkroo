import { buttonVariants, Card } from "@heroui/react";
import {
  EmptyState,
  EmptyStateContent,
  EmptyStateDescription,
  EmptyStateHeader,
  EmptyStateMedia,
  EmptyStateTitle,
} from "@heroui-pro/react";
import { DeviceTheme } from "@web/components/device-theme";
import { Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <DeviceTheme>
      <main className="flex flex-1 flex-col items-center justify-center px-6 py-12">
        <Card className="w-full max-w-lg">
          <EmptyState size="lg">
            <EmptyStateHeader>
              <EmptyStateMedia variant="icon">
                <Search />
              </EmptyStateMedia>
              <EmptyStateTitle aria-level={1}>Page not found</EmptyStateTitle>
              <EmptyStateDescription>
                The page you're looking for doesn't exist or has moved.
              </EmptyStateDescription>
            </EmptyStateHeader>
            <EmptyStateContent>
              <Link href="/" className={buttonVariants()}>
                Go to home
              </Link>
            </EmptyStateContent>
          </EmptyState>
        </Card>
      </main>
    </DeviceTheme>
  );
}
