import { FieldGroup, ListItem, Switch, Text } from "@expo/ui";
import { ChoiceRow } from "@mobile/components/choice-row";
import {
  Detail,
  loadingRow,
  logInRow,
  SettingsForm,
  useSave,
} from "@mobile/components/settings";
import { authClient } from "@mobile/lib/auth-client";
import {
  requestNotifications,
  useNotificationStatus,
} from "@mobile/lib/notifications";
import { useTRPC } from "@mobile/lib/trpc";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  type AlertKind,
  JOB_ALERTS,
  ORDER_ALERTS,
} from "@web/lib/data/settings/types";
import { useThemeColor } from "heroui-native";
import { Linking } from "react-native";

const ALERT_LABEL: Record<AlertKind, string> = {
  accepted: "A Maker accepts",
  requestEnded: "A request ends",
  ready: "Ready for pickup",
  makerMessage: "Messages from Makers",
  newRequest: "New print requests",
  customerPaid: "A customer pays",
  customerCancelled: "A customer cancels",
  customerMessage: "Messages from customers",
};

/** "10:00 pm" */
const HOURS = Array.from({ length: 24 }, (_, hour) => ({
  value: hour,
  label: `${hour % 12 || 12}:00 ${hour < 12 ? "am" : "pm"}`,
}));

const PERMISSION = {
  granted: { value: "On", note: "Change this in your phone's Settings." },
  denied: {
    value: "Off",
    note: "No alerts can reach this phone. Turn them on in your phone's Settings.",
  },
  undetermined: {
    value: "Turn on",
    note: "Turn on notifications to get alerts on this phone.",
  },
} as const;

// One at a time, so quick changes are saved in the order they were made.
const scope = { id: "settings.notifications" };

export default function NotificationSettingsScreen() {
  const trpc = useTRPC();
  const link = useThemeColor("link");
  const session = authClient.useSession();
  const loggedIn = !!session.data?.user;
  const [status, setStatus] = useNotificationStatus();
  const settings = useQuery({
    ...trpc.settings.notifications.get.queryOptions(),
    enabled: loggedIn,
  });
  const save = useSave(trpc.settings.notifications.get.queryKey());
  const { mutateAsync: sendAlert } = useMutation(
    trpc.settings.notifications.setAlert.mutationOptions({ scope }),
  );
  const { mutateAsync: sendQuietHours } = useMutation(
    trpc.settings.notifications.setQuietHours.mutationOptions({ scope }),
  );

  const changePermission = () => {
    if (status !== "undetermined") {
      Linking.openSettings();
      return;
    }
    requestNotifications()
      .then(setStatus)
      .catch(() => Linking.openSettings());
  };

  const data = settings.data;

  const setAlert = (kind: AlertKind, on: boolean) => {
    const show = (phone: boolean) => (s: NonNullable<typeof data>) => ({
      ...s,
      alerts: { ...s.alerts, [kind]: { ...s.alerts[kind], phone } },
    });
    save(show(on), show(!on), () => sendAlert({ kind, channel: "phone", on }));
  };

  const setQuietHours = (
    change: Partial<NonNullable<typeof data>["quietHours"]>,
  ) => {
    if (!data) return;
    const before = data.quietHours;
    const after = { ...before, ...change };
    save(
      (s) => ({ ...s, quietHours: after }),
      (s) => ({ ...s, quietHours: before }),
      () => sendQuietHours(after),
    );
  };

  const alertSwitches = (kinds: readonly AlertKind[]) =>
    data &&
    kinds.map((kind) => (
      <Switch
        key={kind}
        label={ALERT_LABEL[kind]}
        value={data.alerts[kind].phone}
        onValueChange={(on) => setAlert(kind, on)}
      />
    ));

  return (
    <SettingsForm>
      <FieldGroup.Section title="This phone">
        <ListItem
          onPress={status ? changePermission : undefined}
          trailing={<Detail value={status && PERMISSION[status].value} />}
        >
          Notifications
        </ListItem>
        {status ? (
          <FieldGroup.SectionFooter>
            <Text>{PERMISSION[status].note}</Text>
          </FieldGroup.SectionFooter>
        ) : null}
      </FieldGroup.Section>

      {!loggedIn ? (
        session.isPending ? null : (
          <FieldGroup.Section>
            {logInRow(link)}
            <FieldGroup.SectionFooter>
              <Text>Log in to choose which alerts you get.</Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>
        )
      ) : !data ? (
        <FieldGroup.Section>{loadingRow(settings, link)}</FieldGroup.Section>
      ) : (
        <>
          <FieldGroup.Section title="Your orders">
            {alertSwitches(ORDER_ALERTS)}
            <FieldGroup.SectionFooter>
              <Text>
                {`Order updates always show under the bell too.${data.canPushToWeb ? " Browser alerts are set on the website." : ""}`}
              </Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>

          {data.isMaker ? (
            <FieldGroup.Section title="Your print jobs">
              {alertSwitches(JOB_ALERTS)}
            </FieldGroup.Section>
          ) : null}

          <FieldGroup.Section title="Quiet hours">
            <Switch
              label="No sounds at set times"
              value={data.quietHours.on}
              onValueChange={(on) => setQuietHours({ on })}
            />
            {data.quietHours.on ? (
              <ChoiceRow
                title="From"
                value={data.quietHours.from}
                choices={HOURS.filter((h) => h.value !== data.quietHours.until)}
                onChange={(from) => {
                  if (from !== null) setQuietHours({ from });
                }}
              />
            ) : null}
            {data.quietHours.on ? (
              <ChoiceRow
                title="Until"
                value={data.quietHours.until}
                choices={HOURS.filter((h) => h.value !== data.quietHours.from)}
                onChange={(until) => {
                  if (until !== null) setQuietHours({ until });
                }}
              />
            ) : null}
            <FieldGroup.SectionFooter>
              <Text>Alerts still arrive, silently. Singapore time.</Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>
        </>
      )}
    </SettingsForm>
  );
}
