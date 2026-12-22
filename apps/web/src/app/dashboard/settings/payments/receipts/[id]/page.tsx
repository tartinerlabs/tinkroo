import { Skeleton } from "@heroui/react";
import { getReceipt } from "@web/lib/data/settings/payments";
import { formatDate, formatSgd, PAYMENT_LABEL } from "@web/lib/format";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Printable } from "../../../components/printable";

export const metadata: Metadata = { title: "Receipt" };

type Props = PageProps<"/dashboard/settings/payments/receipts/[id]">;

export default function ReceiptPage({ params }: Props) {
  return (
    <Printable
      back={{
        href: "/dashboard/settings/payments",
        label: "Payments and receipts",
      }}
    >
      <Suspense fallback={<Skeleton className="h-96 rounded-2xl" />}>
        <Receipt params={params} />
      </Suspense>
    </Printable>
  );
}

async function Receipt({ params }: Pick<Props, "params">) {
  const receipt = await getReceipt((await params).id);
  if (!receipt) notFound();
  const { company, refund } = receipt;
  const details: [string, string][] = [
    ["Receipt number", receipt.receiptNumber],
    ["Order", receipt.orderId],
    [
      "Paid",
      `${formatDate(receipt.paidAt)} with ${PAYMENT_LABEL[receipt.method]}`,
    ],
    ["Paid by", receipt.customerName],
    ...(company
      ? ([
          ["Company", company.name],
          ["UEN", company.uen],
        ] as [string, string][])
      : []),
    ["Maker", receipt.makerName],
  ];
  return (
    <article className="flex flex-col gap-8">
      <h1 className="font-semibold text-2xl">Receipt</h1>
      <dl className="grid grid-cols-2 gap-2 text-sm">
        {details.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted">{label}</dt>
            <dd className="text-right">{value}</dd>
          </div>
        ))}
      </dl>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-separator border-b text-left text-muted">
            <th className="py-2 font-normal">Model</th>
            <th className="py-2 text-right font-normal">Pieces</th>
          </tr>
        </thead>
        <tbody>
          {receipt.lines.map((line) => (
            <tr key={line.id} className="border-separator border-b">
              <td className="py-2">
                {line.name}
                <span className="block text-muted">
                  {line.material}, {line.colour}
                </span>
              </td>
              <td className="py-2 text-right tabular-nums">{line.quantity}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="grid grid-cols-2 gap-2 text-sm tabular-nums">
        <dt className="text-muted">{receipt.makerName}'s price</dt>
        <dd className="text-right">{formatSgd(receipt.priceCents)}</dd>
        <dt className="text-muted">Service fee</dt>
        <dd className="text-right">{formatSgd(receipt.serviceFeeCents)}</dd>
        <dt className="font-semibold">Total paid</dt>
        <dd className="text-right font-semibold">
          {formatSgd(receipt.totalCents)}
        </dd>
        {refund?.state === "done" ? (
          <>
            <dt className="font-semibold">Refunded {formatDate(refund.at)}</dt>
            <dd className="text-right font-semibold">
              {formatSgd(receipt.refundedCents)}
            </dd>
          </>
        ) : null}
      </dl>
      {refund?.state === "pending" ? (
        <p className="text-sm">Your refund is on its way.</p>
      ) : null}
    </article>
  );
}
