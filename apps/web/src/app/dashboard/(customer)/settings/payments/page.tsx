import { Separator } from "@heroui/react";
import { LinkRow } from "@web/components/settings/link-row";
import { MoreRows } from "@web/components/settings/more-rows";
import { SettingsGroup } from "@web/components/settings/settings-group";
import { SettingsPage } from "@web/components/settings/settings-page";
import { RowSkeleton, TextRow } from "@web/components/settings/text-row";
import {
  getReceiptCompany,
  listReceipts,
  listSavedCards,
  type ReceiptSummary,
} from "@web/lib/data/settings/payments";
import { formatDate, formatSgd } from "@web/lib/format";
import { CreditCard, ReceiptText } from "lucide-react";
import type { Metadata } from "next";
import { Fragment, Suspense } from "react";
import { AddCardButton } from "./components/add-card-button";
import { CompanyRow } from "./components/company-row";
import { RemoveCardButton } from "./components/remove-card-button";

export const metadata: Metadata = { title: "Payments and receipts" };

export default function PaymentsSettingsPage() {
  return (
    <SettingsPage title="Payments and receipts">
      <SettingsGroup
        title="Saved cards"
        note="Cards are kept by Stripe, not Tinkroo. You're charged only when you pay for an accepted order."
      >
        <Suspense fallback={<RowSkeleton />}>
          <Cards />
        </Suspense>
      </SettingsGroup>
      <SettingsGroup title="Receipts">
        <Suspense fallback={<RowSkeleton />}>
          <Receipts />
        </Suspense>
      </SettingsGroup>
      <SettingsGroup title="Business details">
        <Suspense fallback={<RowSkeleton />}>
          <Company />
        </Suspense>
      </SettingsGroup>
    </SettingsPage>
  );
}

async function Cards() {
  const cards = await listSavedCards();
  if (!cards.ok)
    return (
      <TextRow title="Couldn't show your cards" description={cards.error} />
    );
  return (
    <>
      {cards.data.map((card) => {
        const name = `${card.brand} ending ${card.last4}`;
        return (
          <Fragment key={card.id}>
            <TextRow
              icon={<CreditCard aria-hidden="true" />}
              title={name}
              description={`${card.isExpired ? "Expired" : "Expires"} ${card.expires}`}
            >
              <RemoveCardButton id={card.id} name={name} />
            </TextRow>
            <Separator />
          </Fragment>
        );
      })}
      <AddCardButton hasCards={cards.data.length > 0} />
    </>
  );
}

const receiptStatus = ({ refund, paidAt }: ReceiptSummary) =>
  !refund
    ? `Paid ${formatDate(paidAt)}`
    : refund.state === "done"
      ? `Refunded ${formatDate(refund.at)}`
      : "Refund on its way";

async function Receipts() {
  const receipts = await listReceipts();
  if (receipts.length === 0)
    return (
      <TextRow
        title="No receipts yet"
        description="Each order you pay for gets one here."
      />
    );
  return (
    <MoreRows
      all="All receipts"
      rows={receipts.map((r) => ({
        key: r.id,
        row: (
          <LinkRow
            href={`/dashboard/settings/payments/receipts/${r.id}`}
            icon={<ReceiptText aria-hidden="true" />}
            title={r.title}
            description={receiptStatus(r)}
            value={formatSgd(r.totalCents)}
          />
        ),
      }))}
    />
  );
}

async function Company() {
  return <CompanyRow company={await getReceiptCompany()} />;
}
