import { FieldGroup, ListItem, Text } from "@expo/ui";
import { ChoiceRow } from "@mobile/components/choice-row";
import { saveFailed } from "@mobile/components/maker-setup";
import {
  Detail,
  loadingRow,
  logInRow,
  SettingsForm,
  useSave,
} from "@mobile/components/settings";
import { plural } from "@mobile/data/orders";
import { authClient } from "@mobile/lib/auth-client";
import { useTRPC } from "@mobile/lib/trpc";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { singaporeMonth } from "@web/lib/data/settings/statements";
import { formatDay, formatMonth, formatSgd } from "@web/lib/format";
import type { PayoutAccount, PayoutSchedule } from "@web/lib/payouts";
import { createURL } from "expo-linking";
import { router, useFocusEffect } from "expo-router";
import { openAuthSessionAsync } from "expo-web-browser";
import { Chip, useThemeColor } from "heroui-native";
import { useCallback, useState, useTransition } from "react";
import { Alert } from "react-native";

const SCHEDULES: { value: PayoutSchedule; label: string; when: string }[] = [
  {
    value: "daily",
    label: "Every day",
    when: "Paid to your bank as soon as each payment is ready.",
  },
  {
    value: "weekly",
    label: "Every week",
    when: "Paid to your bank on Fridays.",
  },
  {
    value: "monthly",
    label: "Every month",
    when: "Paid to your bank on the 1st.",
  },
];

/** How many statements show before "All statements". */
const FIRST = 3;

function balanceText({ nextPayout, balanceCents }: PayoutAccount) {
  if (nextPayout)
    return `Next payout ${formatSgd(nextPayout.cents)} on ${formatDay(nextPayout.arrivesAt)}`;
  if (balanceCents > 0) return `${formatSgd(balanceCents)} waiting to be paid`;
  if (balanceCents < 0)
    return `${formatSgd(-balanceCents)} comes off your next earnings, after a refund`;
  return "Nothing waiting to be paid";
}

export default function PayoutsSettingsScreen() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const link = useThemeColor("link");
  const loggedIn = !!authClient.useSession().data?.user;
  const payouts = useQuery({
    ...trpc.settings.payouts.get.queryOptions(),
    enabled: loggedIn,
  });
  const data = payouts.data;
  const account = useQuery({
    ...trpc.settings.payouts.account.queryOptions(),
    enabled: loggedIn && !!data?.ready,
  });
  const statements = useQuery({
    ...trpc.settings.payouts.statements.queryOptions(),
    enabled: loggedIn,
  });
  const saveAccount = useSave(trpc.settings.payouts.account.queryKey());
  const { mutateAsync: setSchedule } = useMutation(
    trpc.settings.payouts.setSchedule.mutationOptions({
      // One at a time, so quick changes are saved in the order they were made.
      scope: { id: "settings.payouts" },
    }),
  );
  const { mutateAsync: payoutsLink } = useMutation(
    trpc.maker.payoutsLink.mutationOptions(),
  );
  const { mutateAsync: refreshPayouts } = useMutation(
    trpc.maker.refreshPayouts.mutationOptions(),
  );
  const [showAll, setShowAll] = useState(false);
  const [isPending, startTransition] = useTransition();

  // Coming back from Maker setup, where these details are changed.
  useFocusEffect(
    useCallback(() => {
      const filter = trpc.settings.payouts.get.queryFilter();
      if (queryClient.getQueryData(filter.queryKey))
        queryClient.invalidateQueries(filter);
    }, [queryClient, trpc]),
  );

  // Stripe's own page, in the app's browser. The status is then read from
  // Stripe, never assumed.
  const openStripe = (kind: "setup" | "dashboard") =>
    startTransition(async () => {
      try {
        const returnUrl = createURL("settings/payouts");
        const result = await payoutsLink({ kind, returnUrl });
        if (!result.ok) {
          Alert.alert("Couldn't open Stripe", result.error);
          return;
        }
        await openAuthSessionAsync(result.data.url, returnUrl);
        await refreshPayouts();
        await Promise.all([
          queryClient.invalidateQueries(trpc.settings.payouts.pathFilter()),
          queryClient.invalidateQueries(trpc.maker.setup.queryFilter()),
        ]);
      } catch (error) {
        saveFailed(error, "Couldn't open Stripe");
      }
    });

  if (!loggedIn) {
    return (
      <SettingsForm>
        <FieldGroup.Section>{logInRow(link)}</FieldGroup.Section>
      </SettingsForm>
    );
  }

  const stripe = account.data?.ok ? account.data.data : undefined;
  const thisMonth = singaporeMonth(new Date());
  const openProfile = () => router.push("/maker-setup/profile");

  const stripeRow = (
    kind: "setup" | "dashboard",
    title: string,
    description: string,
  ) => (
    <ListItem
      supportingText={description}
      onPress={isPending ? undefined : () => openStripe(kind)}
    >
      <Text textStyle={{ color: link }}>
        {isPending ? "Opening Stripe…" : title}
      </Text>
    </ListItem>
  );

  return (
    <SettingsForm>
      <FieldGroup.Section title="Getting paid">
        {!data ? (
          loadingRow(payouts, link)
        ) : // Stripe's form starts from the Maker's details, so those come first.
        !data.hasDetails ? (
          <ListItem
            supportingText="We use your name and phone to start your payouts form."
            trailing={<Detail />}
            onPress={openProfile}
          >
            Add your details
          </ListItem>
        ) : !data.started ? (
          stripeRow(
            "setup",
            "Set up payouts",
            "You'll fill in a short form on Stripe's secure page, then come back here.",
          )
        ) : data.actionNeeded ? (
          stripeRow(
            "setup",
            "Stripe needs a few more details",
            "Until you add them, we can't pay you for new orders.",
          )
        ) : !data.ready ? (
          stripeRow(
            "setup",
            "Payouts aren't on yet",
            "Stripe is checking your details. Open Stripe to see how it's going.",
          )
        ) : null}
        {!data?.ready ? null : !account.data ? (
          loadingRow(account, link)
        ) : !account.data.ok ? (
          <ListItem
            supportingText={account.data.error}
            onPress={account.isFetching ? undefined : () => account.refetch()}
          >
            <Text textStyle={{ color: link }}>Try again</Text>
          </ListItem>
        ) : (
          <ListItem
            supportingText={balanceText(account.data.data)}
            trailing={
              account.data.data.bank && !data.actionNeeded ? (
                <Chip size="sm" variant="soft" color="success">
                  <Chip.Label>Ready</Chip.Label>
                </Chip>
              ) : undefined
            }
          >
            {account.data.data.bank
              ? `${account.data.data.bank.name} ending ${account.data.data.bank.last4}`
              : "No bank account"}
          </ListItem>
        )}
        {data?.ready
          ? stripeRow(
              "dashboard",
              "Change bank account",
              "Opens Stripe, which pays you",
            )
          : null}
      </FieldGroup.Section>

      {data?.ready && stripe ? (
        <FieldGroup.Section>
          <ChoiceRow
            title="Pay me"
            value={stripe.schedule}
            // Only while Stripe has a schedule we don't offer.
            none={stripe.schedule ? undefined : "Choose"}
            choices={SCHEDULES}
            onChange={(every) => {
              if (!every) return;
              const show =
                (schedule: PayoutSchedule | null) =>
                (current: NonNullable<typeof account.data>) =>
                  current.ok
                    ? {
                        ok: true as const,
                        data: { ...current.data, schedule },
                      }
                    : current;
              saveAccount(show(every), show(stripe.schedule), () =>
                setSchedule({ every }),
              );
            }}
          />
          <FieldGroup.SectionFooter>
            <Text>
              {SCHEDULES.find((s) => s.value === stripe.schedule)?.when ??
                "Choose how often your bank is paid."}
            </Text>
          </FieldGroup.SectionFooter>
        </FieldGroup.Section>
      ) : null}

      <FieldGroup.Section title="Statements">
        {!statements.data ? (
          loadingRow(statements, link)
        ) : statements.data.length === 0 ? (
          <ListItem supportingText="You'll get one for each month a customer pays you.">
            No statements yet
          </ListItem>
        ) : (
          (showAll ? statements.data : statements.data.slice(0, FIRST)).map(
            ({ month, jobs, earnedCents }) => (
              <ListItem
                key={month}
                supportingText={`${month === thisMonth ? "So far, " : ""}${plural(jobs, "job")}`}
                trailing={<Detail value={formatSgd(earnedCents)} />}
                onPress={() =>
                  router.push({
                    pathname: "/settings/statement/[month]",
                    params: { month },
                  })
                }
              >
                {formatMonth(month)}
              </ListItem>
            ),
          )
        )}
        {statements.data && statements.data.length > FIRST ? (
          <ListItem onPress={() => setShowAll(!showAll)}>
            <Text textStyle={{ color: link }}>
              {showAll
                ? "Show fewer"
                : `All statements (${statements.data.length})`}
            </Text>
          </ListItem>
        ) : null}
        <FieldGroup.SectionFooter>
          <Text>
            What you earned after Tinkroo's fee, by the day customers paid.
          </Text>
        </FieldGroup.SectionFooter>
      </FieldGroup.Section>

      {data ? (
        <FieldGroup.Section title="Business details">
          <ListItem
            supportingText={
              data.kind === "business"
                ? `Registered business${data.uen ? `, ${data.uen}` : ""}`
                : data.kind
                  ? "Individual"
                  : "Not added"
            }
            trailing={<Detail />}
            onPress={openProfile}
          >
            Printing as
          </ListItem>
          <ListItem
            supportingText={data.phone ?? "Not added"}
            trailing={<Detail />}
            onPress={openProfile}
          >
            Phone number
          </ListItem>
          <FieldGroup.SectionFooter>
            <Text>Only Tinkroo sees these.</Text>
          </FieldGroup.SectionFooter>
        </FieldGroup.Section>
      ) : null}
    </SettingsForm>
  );
}
