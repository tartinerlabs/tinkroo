import { Breadcrumbs } from "@heroui/react";

export function OrderBreadcrumbs({ id }: { id: string }) {
  return (
    <Breadcrumbs className="mb-4">
      <Breadcrumbs.Item href="/dashboard/orders">Orders</Breadcrumbs.Item>
      <Breadcrumbs.Item>
        <span className="font-mono tabular-nums">{id}</span>
      </Breadcrumbs.Item>
    </Breadcrumbs>
  );
}
