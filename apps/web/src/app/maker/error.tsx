"use client";

import { Button, buttonVariants, Card } from "@heroui/react";
import {
  EmptyState,
  EmptyStateContent,
  EmptyStateDescription,
  EmptyStateHeader,
  EmptyStateMedia,
  EmptyStateTitle,
} from "@heroui-pro/react";
import { CircleAlert } from "lucide-react";
import Link from "next/link";

export default function DashboardError({ retry }: { retry: () => void }) {
  return (
    <Card>
      <EmptyState size="lg">
        <EmptyStateHeader>
          <EmptyStateMedia variant="icon">
            <CircleAlert />
          </EmptyStateMedia>
          <EmptyStateTitle aria-level={1}>Something went wrong</EmptyStateTitle>
          <EmptyStateDescription>
            We couldn't load this page. Please try again in a moment.
          </EmptyStateDescription>
        </EmptyStateHeader>
        <EmptyStateContent>
          <Button onPress={() => retry()}>Try again</Button>
          <Link
            href="/maker/requests"
            className={buttonVariants({ variant: "secondary" })}
          >
            Go to Requests
          </Link>
        </EmptyStateContent>
      </EmptyState>
    </Card>
  );
}
