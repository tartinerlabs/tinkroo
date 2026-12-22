import { serializePaymentsSettings } from "@web/app/dashboard/(customer)/settings/payments/search-params";
import { receiptLink } from "@web/lib/data/settings/payments";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";

/** Opens Stripe's receipt for a payment, by its id or by order number. */
export async function GET(
  _request: Request,
  { params }: RouteContext<"/api/receipts/[id]">,
) {
  const result = await receiptLink((await params).id);
  if (result.ok) return NextResponse.redirect(result.data.url, 303);
  redirect(
    serializePaymentsSettings("/dashboard/settings/payments", {
      receiptError: result.error,
    }),
  );
}
