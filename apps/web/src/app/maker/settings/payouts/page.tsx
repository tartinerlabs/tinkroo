import { Alert, buttonVariants, Separator } from "@heroui/react";
import { serializePayoutsStart } from "@web/app/api/payouts/start/search-params";
import { serializeOnboarding } from "@web/app/maker/onboarding/search-params";
import { LinkRow } from "@web/components/settings/link-row";
import { MoreRows } from "@web/components/settings/more-rows";
import { SettingsGroup } from "@web/components/settings/settings-group";
import { SettingsPage } from "@web/components/settings/settings-page";
import { StatusMark } from "@web/components/settings/status-mark";
import { RowSkeleton, TextRow } from "@web/components/settings/text-row";
import {
  getPayoutAccount,
  getPayoutSettings,
  listStatements,
} from "@web/lib/data/settings/payouts";
import { singaporeMonth } from "@web/lib/data/settings/statements";
import { formatDay, formatMonth, formatSgd } from "@web/lib/format";
import type { PayoutAccount } from "@web/lib/payouts";
import { Download, Landmark } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ScheduleRow } from "./components/schedule-row";
import { loadPayoutsSettingsSearchParams } from "./search-params";

export const metadata: Metadata = { title: "Payouts" };

const START = "/api/payouts/start";

export default function PayoutsSettingsPage({
  searchParams,
}: PageProps<"/maker/settings/payouts">) {
  return (
    <SettingsPage title="Payouts">
      <Suspense fallback={null}>
        <StripeError searchParams={searchParams} />
      </Suspense>
      <SettingsGroup title="Getting paid">
        <Suspense fallback={<RowSkeleton />}>
          <GettingPaid />
        </Suspense>
      </SettingsGroup>
      <SettingsGroup title="Statements">
        <Suspense fallback={<RowSkeleton />}>
          <Statements />
        </Suspense>
      </SettingsGroup>
      <SettingsGroup title="Business details">
        <Suspense fallback={<RowSkeleton />}>
          <BusinessDetails />
        </Suspense>
      </SettingsGroup>
    </SettingsPage>
  );
}

/** From a failed trip to Stripe. */
async function StripeError({
  searchParams,
}: Pick<PageProps<"/maker/settings/payouts">, "searchParams">) {
  const { payoutsError } = await loadPayoutsSettingsSearchParams(searchParams);
  if (!payoutsError) return null;
  return (
    <Alert status="danger">
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Title>Couldn't open Stripe</Alert.Title>
        <Alert.Description>{payoutsError}</Alert.Description>
      </Alert.Content>
    </Alert>
  );
}

async function GettingPaid() {
  const payouts = await getPayoutSettings();
  const setup = serializePayoutsStart(START, { from: "settings" });

  // Stripe's form starts from the Maker's details, so those come first
  if (!payouts.hasDetails)
    return (
      <LinkRow
        href={serializeOnboarding("/maker/onboarding", { step: "profile" })}
        title="Add your details"
        description="We use your name and phone to start your payouts form."
      />
    );
  if (!payouts.started)
    return (
      <LinkRow
        isExternal
        href={setup}
        icon={<Landmark aria-hidden="true" />}
        title="Set up payouts"
        description="You'll fill in a short form on Stripe's secure page, then come back here."
      />
    );
  return (
    <>
      {payouts.actionNeeded || !payouts.ready ? (
        <>
          <LinkRow
            isExternal
            href={setup}
            title={
              payouts.actionNeeded
                ? "Stripe needs a few more details"
                : "Payouts aren't on yet"
            }
            description={
              payouts.actionNeeded
                ? "Until you add them, we can't pay you for new orders."
                : "Stripe is checking your details. Open Stripe to see how it's going."
            }
          />
          {payouts.ready ? <Separator /> : null}
        </>
      ) : null}
      {payouts.ready ? (
        <Suspense fallback={<RowSkeleton />}>
          <Account isReady={!payouts.actionNeeded} />
        </Suspense>
      ) : null}
    </>
  );
}

function balanceText({ nextPayout, balanceCents }: PayoutAccount) {
  if (nextPayout)
    return `Next payout ${formatSgd(nextPayout.cents)} on ${formatDay(nextPayout.arrivesAt)}`;
  if (balanceCents > 0) return `${formatSgd(balanceCents)} waiting to be paid`;
  if (balanceCents < 0)
    return `${formatSgd(-balanceCents)} comes off your next earnings, after a refund`;
  return "Nothing waiting to be paid";
}

/** What Stripe knows. If Stripe is down, only this row says so. */
async function Account({ isReady }: { isReady: boolean }) {
  const account = await getPayoutAccount();
  const changeBank = (
    <LinkRow
      isExternal
      href={serializePayoutsStart(START, {
        kind: "dashboard",
        from: "settings",
      })}
      title="Change bank account"
      description="Opens Stripe, which pays you"
    />
  );
  if (!account.ok)
    return (
      <>
        <TextRow
          icon={<Landmark aria-hidden="true" />}
          title="Couldn't show your bank details"
          description={account.error}
        />
        <Separator />
        {changeBank}
      </>
    );
  const { bank, schedule } = account.data;
  return (
    <>
      <TextRow
        icon={<Landmark aria-hidden="true" />}
        title={bank ? `${bank.name} ending ${bank.last4}` : "No bank account"}
        description={balanceText(account.data)}
      >
        {bank && isReady ? <StatusMark>Ready</StatusMark> : null}
      </TextRow>
      <Separator />
      {changeBank}
      <Separator />
      <ScheduleRow schedule={schedule} />
    </>
  );
}

async function Statements() {
  const statements = await listStatements();
  if (statements.length === 0)
    return (
      <TextRow
        title="No statements yet"
        description="You'll get one for each month a customer pays you."
      />
    );
  const thisMonth = singaporeMonth(new Date());
  return (
    <MoreRows
      all="All statements"
      rows={statements.map(({ month, jobs, earnedCents }) => {
        const count = `${jobs} ${jobs === 1 ? "job" : "jobs"}`;
        return {
          key: month,
          row: (
            <LinkRow
              href={`/dashboard/settings/payouts/statements/${month}`}
              icon={<Download aria-hidden="true" />}
              title={formatMonth(month)}
              description={month === thisMonth ? `So far, ${count}` : count}
              value={formatSgd(earnedCents)}
            />
          ),
        };
      })}
    />
  );
}

async function BusinessDetails() {
  const { kind, uen, phone } = await getPayoutSettings();
  const change = (label: string) => (
    <Link
      href={serializeOnboarding("/maker/onboarding", {
        step: "profile",
        from: "profile",
      })}
      aria-label={label}
      className={buttonVariants({ variant: "tertiary", className: "h-11" })}
    >
      Change
    </Link>
  );
  return (
    <>
      <TextRow
        title="Printing as"
        description={
          kind === "business"
            ? `Registered business${uen ? `, ${uen}` : ""}`
            : kind
              ? "Individual"
              : "Not added"
        }
      >
        {change("Change what you print as")}
      </TextRow>
      <Separator />
      <TextRow
        title="Phone number"
        description={`${phone ? "" : "Not added. "}Only Tinkroo sees this.`}
      >
        {change("Change phone number")}
      </TextRow>
    </>
  );
}
