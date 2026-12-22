import { Alert, Separator } from "@heroui/react";
import { LinkRow } from "@web/components/settings/link-row";
import { MoreRows } from "@web/components/settings/more-rows";
import { SettingsGroup } from "@web/components/settings/settings-group";
import { SettingsPage } from "@web/components/settings/settings-page";
import { RowSkeleton, TextRow } from "@web/components/settings/text-row";
import {
  listReceipts,
  listSavedCards,
  type ReceiptSummary,
} from "@web/lib/data/settings/payments";
import { formatDate, formatSgd } from "@web/lib/format";
import { CreditCard, Download } from "lucide-react";
import type { Metadata } from "next";
import { Fragment, Suspense } from "react";
import { AddCardButton } from "./components/add-card-button";
import { RemoveCardButton } from "./components/remove-card-button";
import { loadPaymentsSettingsSearchParams } from "./search-params";

export const metadata: Metadata = { title: "Payments and receipts" };

export default function PaymentsSettingsPage({
  searchParams,
}: PageProps<"/dashboard/settings/payments">) {
  return (
    <SettingsPage title="Payments and receipts">
      <Suspense fallback={null}>
        <ReceiptError searchParams={searchParams} />
      </Suspense>
      <SettingsGroup
        title="Saved cards"
        note="Cards are kept by Stripe, not Tinkroo. You're charged only when you pay for an accepted order."
      >
        <Suspense fallback={<RowSkeleton />}>
          <Cards />
        </Suspense>
      </SettingsGroup>
      <SettingsGroup title="Receipts" note="Receipts open on Stripe.">
        <Suspense fallback={<RowSkeleton />}>
          <Receipts />
        </Suspense>
      </SettingsGroup>
    </SettingsPage>
  );
}

/** From a receipt that didn't open. */
async function ReceiptError({
  searchParams,
}: Pick<PageProps<"/dashboard/settings/payments">, "searchParams">) {
  const { receiptError } = await loadPaymentsSettingsSearchParams(searchParams);
  if (!receiptError) return null;
  return (
    <Alert status="danger">
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Title>Couldn't open the receipt</Alert.Title>
        <Alert.Description>{receiptError}</Alert.Description>
      </Alert.Content>
    </Alert>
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
            href={`/api/receipts/${r.id}`}
            isExternal
            icon={<Download aria-hidden="true" />}
            title={r.title}
            description={receiptStatus(r)}
            value={formatSgd(r.totalCents)}
          />
        ),
      }))}
    />
  );
}
