import { getOwnerProfile } from "@web/lib/data/maker/setup";
import { getReadyOnOptions, getRequest } from "@web/lib/data/orders/requests";
import type { Metadata } from "next";
import { io } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { RequestDetail } from "./components/request-detail";
import { RequestDetailSkeleton } from "./components/request-detail-skeleton";

export const metadata: Metadata = { title: "Request" };

export default function RequestPage({
  params,
}: PageProps<"/maker/requests/[id]">) {
  return (
    <Suspense fallback={<RequestDetailSkeleton />}>
      <RequestData params={params} />
    </Suspense>
  );
}

async function RequestData({
  params,
}: Pick<PageProps<"/maker/requests/[id]">, "params">) {
  const { id } = await params;
  const [request, readyOn, profile] = await Promise.all([
    getRequest(id),
    getReadyOnOptions(id),
    getOwnerProfile(),
  ]);
  if (!request) notFound();
  if (request.state === "accepted") redirect(`/maker/jobs/${request.id}`);

  // Read the clock at request time, not in a prerender
  await io();
  return (
    <RequestDetail
      request={request}
      readyOn={readyOn}
      postalCode={profile.postalCode}
      ownerArea={profile.area}
      prices={profile.prices}
      now={Date.now()}
    />
  );
}
