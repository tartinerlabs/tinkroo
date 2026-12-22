import { Skeleton } from "@heroui/react";
import { getStatement } from "@web/lib/data/settings/payouts";
import { formatDay, formatMonth, formatSgd } from "@web/lib/format";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Printable } from "../../../components/printable";

export const metadata: Metadata = { title: "Statement" };

type Props = PageProps<"/dashboard/settings/payouts/statements/[month]">;

export default function StatementPage({ params }: Props) {
  return (
    <Printable back={{ href: "/maker/settings/payouts", label: "Payouts" }}>
      <Suspense fallback={<Skeleton className="h-96 rounded-2xl" />}>
        <Statement params={params} />
      </Suspense>
    </Printable>
  );
}

/** "- S$ 9.50" for money taken off. */
const minus = (cents: number) => (cents > 0 ? `- ${formatSgd(cents)}` : "");
const signed = (cents: number) =>
  cents < 0 ? minus(-cents) : formatSgd(cents);

async function Statement({ params }: Pick<Props, "params">) {
  const statement = await getStatement((await params).month);
  if (!statement) notFound();
  const { returnedCents } = statement;
  return (
    <article className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <h1 className="font-semibold text-2xl">
          {formatMonth(statement.month)} statement
        </h1>
        <p className="text-muted text-sm">
          {statement.makerName}. Dates are the day the customer paid, or was
          refunded.
        </p>
      </header>
      <div className="overflow-x-auto">
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr className="border-separator border-b text-left text-muted">
              <th className="py-2 pr-4 font-normal">Date</th>
              <th className="py-2 pr-4 font-normal">Job</th>
              <th className="py-2 pr-4 text-right font-normal">Your price</th>
              <th className="py-2 pr-4 text-right font-normal">Tinkroo fee</th>
              {returnedCents > 0 ? (
                <th className="py-2 pr-4 text-right font-normal">Refunded</th>
              ) : null}
              <th className="py-2 text-right font-normal">You earned</th>
            </tr>
          </thead>
          <tbody>
            {statement.lines.map((line) => (
              <tr
                key={`${line.orderId}-${line.at}`}
                className="border-separator border-b"
              >
                <td className="whitespace-nowrap py-2 pr-4">
                  {formatDay(line.at)}
                </td>
                <td className="py-2 pr-4">
                  {line.title}
                  <span className="block text-muted">{line.orderId}</span>
                </td>
                <td className="whitespace-nowrap py-2 pr-4 text-right">
                  {line.priceCents > 0 ? formatSgd(line.priceCents) : ""}
                </td>
                <td className="whitespace-nowrap py-2 pr-4 text-right">
                  {minus(line.feeCents)}
                </td>
                {returnedCents > 0 ? (
                  <td className="whitespace-nowrap py-2 pr-4 text-right">
                    {minus(line.returnedCents)}
                  </td>
                ) : null}
                <td className="whitespace-nowrap py-2 text-right">
                  {signed(line.earnedCents)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-semibold">
              <td className="py-2 pr-4" colSpan={2}>
                Total, {statement.jobs} {statement.jobs === 1 ? "job" : "jobs"}
              </td>
              <td className="whitespace-nowrap py-2 pr-4 text-right">
                {formatSgd(statement.priceCents)}
              </td>
              <td className="whitespace-nowrap py-2 pr-4 text-right">
                {minus(statement.feeCents)}
              </td>
              {returnedCents > 0 ? (
                <td className="whitespace-nowrap py-2 pr-4 text-right">
                  {minus(returnedCents)}
                </td>
              ) : null}
              <td className="whitespace-nowrap py-2 text-right">
                {signed(statement.earnedCents)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </article>
  );
}
