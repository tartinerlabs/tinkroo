import { Skeleton } from "@heroui/react";
import { getOrderOptions } from "@web/lib/data/order-options";
import type { Metadata } from "next";
import { Suspense } from "react";
import { ModelView } from "./components/model-view";

export const metadata: Metadata = { title: "Model" };

/**
 * One model: an idea, or one in Saved or the cart. Saved and the cart live in
 * the customer store (this browser while logged out), so the page reads the
 * model there.
 */
export default function ModelPage({
  params,
}: PageProps<"/dashboard/models/[modelId]">) {
  return (
    <Suspense fallback={<Skeleton className="mt-6 h-96 rounded-2xl" />}>
      <Model params={params} />
    </Suspense>
  );
}

async function Model({
  params,
}: Pick<PageProps<"/dashboard/models/[modelId]">, "params">) {
  const [{ modelId }, { materials, colours }] = await Promise.all([
    params,
    getOrderOptions(),
  ]);
  return (
    <ModelView
      modelId={decodeURIComponent(modelId)}
      materials={materials}
      colours={colours}
    />
  );
}
