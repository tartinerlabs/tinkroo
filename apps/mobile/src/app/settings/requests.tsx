import { FieldGroup, ListItem, Switch, Text } from "@expo/ui";
import { ChoiceRow } from "@mobile/components/choice-row";
import { SetupFallback } from "@mobile/components/maker-setup";
import {
  Detail,
  logInRow,
  SettingsForm,
  useSave,
} from "@mobile/components/settings";
import { dayLabel, plural } from "@mobile/data/jobs";
import { authClient } from "@mobile/lib/auth-client";
import { useTRPC } from "@mobile/lib/trpc";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { breakUntil } from "@web/lib/data/settings/break-until";
import {
  type BreakLength,
  CUSTOMER_KM,
  JOB_LIMITS,
  MOST_PIECES,
  SMALLEST_ORDER_CENTS,
  USUAL_DAYS,
} from "@web/lib/data/settings/choices";
import type { RequestSettingsChanges } from "@web/lib/data/settings/requests";
import { router } from "expo-router";
import { useThemeColor } from "heroui-native";

const BREAKS: { value: BreakLength; label: string }[] = [
  { value: "tomorrow", label: "Until tomorrow" },
  { value: "week", label: "For 1 week" },
  { value: "fortnight", label: "For 2 weeks" },
];

// One at a time, so quick changes are saved in the order they were made.
const scope = { id: "settings.requests" };

export default function RequestSettingsScreen() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const link = useThemeColor("link");
  const session = authClient.useSession();
  const loggedIn = !!session.data?.user;
  const settings = useQuery({
    ...trpc.settings.requests.get.queryOptions(),
    enabled: loggedIn,
  });
  const save = useSave(trpc.settings.requests.get.queryKey());
  const { mutateAsync: send } = useMutation(
    trpc.settings.requests.update.mutationOptions({ scope }),
  );
  const { mutateAsync: sendBreak } = useMutation(
    trpc.settings.requests.setBreak.mutationOptions({ scope }),
  );
  const { mutateAsync: sendAccepting } = useMutation(
    trpc.maker.setAcceptingJobs.mutationOptions({ scope }),
  );

  if (!loggedIn && !session.isPending) {
    return (
      <SettingsForm>
        <FieldGroup.Section>{logInRow(link)}</FieldGroup.Section>
      </SettingsForm>
    );
  }

  const data = settings.data;
  if (data === undefined)
    return (
      <SetupFallback setup={settings} title="Couldn’t load your settings" />
    );

  if (data === null) {
    return (
      <SettingsForm>
        <FieldGroup.Section>
          <ListItem
            onPress={() => router.push("/maker-setup")}
            trailing={<Detail />}
          >
            <Text textStyle={{ color: link }}>Set up as a Maker</Text>
          </ListItem>
          <FieldGroup.SectionFooter>
            <Text>Finish your Maker setup first.</Text>
          </FieldGroup.SectionFooter>
        </FieldGroup.Section>
      </SettingsForm>
    );
  }

  const update = (
    change: RequestSettingsChanges,
    before: RequestSettingsChanges,
  ) =>
    save(
      (s) => ({ ...s, ...change }),
      (s) => ({ ...s, ...before }),
      () => send(change),
    );

  const setAccepting = async (acceptingJobs: boolean) => {
    const saved = await save(
      (s) => ({ ...s, acceptingJobs }),
      (s) => ({ ...s, acceptingJobs: !acceptingJobs }),
      () => sendAccepting({ on: acceptingJobs }),
    );
    if (saved)
      queryClient.invalidateQueries({ queryKey: trpc.maker.setup.queryKey() });
  };

  const setBreak = (length: BreakLength | null) => {
    const until = length && breakUntil(length, new Date()).toISOString();
    save(
      (s) => ({ ...s, breakUntil: until }),
      (s) => ({ ...s, breakUntil: data.breakUntil }),
      () => sendBreak({ length }),
    );
  };

  const breakDay = data.breakUntil && dayLabel(data.breakUntil);
  const mustFinishSetup = !data.canGoLive && !data.acceptingJobs;

  return (
    <SettingsForm>
      <FieldGroup.Section title="Availability">
        <Switch
          label="Take new requests"
          value={data.acceptingJobs}
          disabled={mustFinishSetup}
          onValueChange={setAccepting}
        />
        {mustFinishSetup ? (
          <ListItem
            onPress={() => router.push("/maker-setup")}
            trailing={<Detail />}
          >
            <Text textStyle={{ color: link }}>Your Maker setup</Text>
          </ListItem>
        ) : null}
        <FieldGroup.SectionFooter>
          <Text>
            {mustFinishSetup
              ? "Finish your Maker setup to turn this on."
              : "Turn off to hide from customers. Jobs you've accepted carry on."}
          </Text>
        </FieldGroup.SectionFooter>
      </FieldGroup.Section>

      <FieldGroup.Section>
        <ChoiceRow<string>
          title="Take a break"
          none="No break"
          value={data.breakUntil}
          choices={
            data.breakUntil
              ? [
                  { value: data.breakUntil, label: `Until ${breakDay}` },
                  ...BREAKS,
                ]
              : BREAKS
          }
          onChange={(picked) =>
            setBreak(BREAKS.find((b) => b.value === picked)?.value ?? null)
          }
        />
        <FieldGroup.SectionFooter>
          <Text>
            {!breakDay
              ? "Going away? Requests start again by themselves."
              : data.acceptingJobs
                ? `Requests start again on ${breakDay}.`
                : `Your break ends on ${breakDay}, but you won't get requests until you turn on Take new requests.`}
          </Text>
        </FieldGroup.SectionFooter>
      </FieldGroup.Section>

      <FieldGroup.Section>
        <ChoiceRow
          title="Jobs at one time"
          none="No limit"
          value={data.maxJobs}
          choices={JOB_LIMITS.map((n) => ({ value: n, label: `${n} jobs` }))}
          onChange={(maxJobs) => update({ maxJobs }, { maxJobs: data.maxJobs })}
        />
        <FieldGroup.SectionFooter>
          <Text>We hide you from customers while you're full.</Text>
        </FieldGroup.SectionFooter>
      </FieldGroup.Section>

      <FieldGroup.Section title="Requests you want">
        <ChoiceRow
          title="Customers within"
          none="Any distance"
          value={data.requestMaxKm}
          choices={CUSTOMER_KM.map((n) => ({ value: n, label: `${n} km` }))}
          onChange={(requestMaxKm) =>
            update({ requestMaxKm }, { requestMaxKm: data.requestMaxKm })
          }
        />
        <ChoiceRow
          title="Smallest order"
          none="Any amount"
          value={data.requestMinCents}
          choices={SMALLEST_ORDER_CENTS.map((n) => ({
            value: n,
            label: `S$ ${n / 100}`,
          }))}
          onChange={(requestMinCents) =>
            update(
              { requestMinCents },
              { requestMinCents: data.requestMinCents },
            )
          }
        />
        <ChoiceRow
          title="Most pieces in one order"
          none="Any number"
          value={data.requestMaxPieces}
          choices={MOST_PIECES.map((n) => ({
            value: n,
            label: `${n} pieces`,
          }))}
          onChange={(requestMaxPieces) =>
            update(
              { requestMaxPieces },
              { requestMaxPieces: data.requestMaxPieces },
            )
          }
        />
        <FieldGroup.SectionFooter>
          <Text>
            You won't be offered requests outside these. We work out an order's
            amount from your prices. If we can't, you may still be offered it.
          </Text>
        </FieldGroup.SectionFooter>
      </FieldGroup.Section>

      <FieldGroup.Section title="When you accept">
        <ListItem
          onPress={() => router.push("/settings/first-message")}
          supportingText={
            data.firstMessage || "Sent to the chat for you. None yet."
          }
          trailing={<Detail />}
        >
          First message to the customer
        </ListItem>
        <ChoiceRow
          title="Usual time to print"
          none="No preference"
          value={data.usualDays}
          choices={USUAL_DAYS.map((n) => ({
            value: n,
            label: n === 7 ? "1 week" : plural(n, "day"),
          }))}
          onChange={(usualDays) =>
            update({ usualDays }, { usualDays: data.usualDays })
          }
        />
        <FieldGroup.SectionFooter>
          <Text>
            Your usual time fills in the ready date. You can change it.
          </Text>
        </FieldGroup.SectionFooter>
      </FieldGroup.Section>
    </SettingsForm>
  );
}
