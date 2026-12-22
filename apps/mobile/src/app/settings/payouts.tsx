import { FieldGroup, ListItem, Text } from "@expo/ui";
import { ChoiceRow } from "@mobile/components/choice-row";
import { saveFailed } from "@mobile/components/maker-setup";
import {
  Detail,
  loadingRow,
  logInRow,
  SettingsForm,
  StatusMark,
  Supporting,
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
import { useThemeColor } from "heroui-native";
import { useCallback, useState, useTransition } from "react";
import { Alert } from "react-native";

const SCHEDULES: { value: PayoutSchedule; label: string }[] = [
  { value: "daily", label: "Every day" },
  { value: "weekly", label: "Every week" },
  { value: "monthly", label: "Every month" },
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
      supportingText={<Supporting>{description}</Supporting>}
      trailing={<Detail isExternal />}
      onPress={isPending ? undefined : () => openStripe(kind)}
    >
      {isPending ? "Opening Stripe…" : title}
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
            supportingText={
              <Supporting>
                We use your name and phone to start your payouts form.
              </Supporting>
            }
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
            supportingText={<Supporting>{account.data.error}</Supporting>}
            onPress={account.isFetching ? undefined : () => account.refetch()}
          >
            <Text textStyle={{ color: link }}>Try again</Text>
          </ListItem>
        ) : (
          <ListItem
            supportingText={
              <Supporting>{balanceText(account.data.data)}</Supporting>
            }
            trailing={
              account.data.data.bank && !data.actionNeeded ? (
                <StatusMark>Ready</StatusMark>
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
        {data?.ready && stripe ? (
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
        ) : null}
      </FieldGroup.Section>

      <FieldGroup.Section title="Statements">
        {!statements.data ? (
          loadingRow(statements, link)
        ) : statements.data.length === 0 ? (
          <ListItem
            supportingText={
              <Supporting>
                You'll get one for each month a customer pays you.
              </Supporting>
            }
          >
            No statements yet
          </ListItem>
        ) : (
          (showAll ? statements.data : statements.data.slice(0, FIRST)).map(
            ({ month, jobs, earnedCents }) => (
              <ListItem
                key={month}
                supportingText={
                  <Supporting>{`${month === thisMonth ? "So far, " : ""}${plural(jobs, "job")}`}</Supporting>
                }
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
          <ListItem
            onPress={() => setShowAll(!showAll)}
            trailing={showAll ? undefined : <Detail />}
          >
            {showAll ? "Show fewer" : "All statements"}
          </ListItem>
        ) : null}
      </FieldGroup.Section>

      {data ? (
        <FieldGroup.Section title="Business details">
          <ListItem
            supportingText={
              <Supporting>
                {data.kind === "business"
                  ? `Registered business${data.uen ? `, ${data.uen}` : ""}`
                  : data.kind
                    ? "Individual"
                    : "Not added"}
              </Supporting>
            }
            trailing={<Detail />}
            onPress={openProfile}
          >
            Printing as
          </ListItem>
          <ListItem
            supportingText={
              <Supporting>
                {`${data.phone ? "" : "Not added. "}Only Tinkroo sees this.`}
              </Supporting>
            }
            trailing={<Detail />}
            onPress={openProfile}
          >
            Phone number
          </ListItem>
        </FieldGroup.Section>
      ) : null}
    </SettingsForm>
  );
}
