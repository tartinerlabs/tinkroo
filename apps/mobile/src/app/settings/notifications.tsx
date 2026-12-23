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
  type EmailAlertKind,
  isEmailAlert,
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
  customerMessage: "Messages",
};

/** Where an alert arrives; null is nowhere. */
type Place = "both" | "phone" | "web";
const PLACES: { value: Place; label: string }[] = [
  { value: "both", label: "Phone, web" },
  { value: "phone", label: "Phone" },
  { value: "web", label: "Web" },
];
const PHONE_ONLY = PLACES.filter((p) => p.value === "phone");
const isOnWeb = (place: Place | null) => place === "both" || place === "web";

/** "10:00 pm" */
const HOURS = Array.from({ length: 24 }, (_, hour) => ({
  value: hour,
  label: `${hour % 12 || 12}:00 ${hour < 12 ? "am" : "pm"}`,
}));

const PERMISSION = {
  granted: { value: "On", note: "Opens your phone's Settings." },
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

  const setAlert = (kind: AlertKind, place: Place | null) => {
    if (!data) return;
    const before = data.alerts[kind];
    const after = data.canPushToWeb
      ? { phone: place !== null && place !== "web", web: isOnWeb(place) }
      : { phone: place !== null, web: before.web };
    // Leaves email alone: its switch may have changed in the meantime
    const show =
      ({ phone, web }: typeof after) =>
      (s: typeof data) => ({
        ...s,
        alerts: { ...s.alerts, [kind]: { ...s.alerts[kind], phone, web } },
      });
    save(show(after), show(before), async () => {
      for (const channel of ["phone", "web"] as const) {
        if (after[channel] === before[channel]) continue;
        const result = await sendAlert({ kind, channel, on: after[channel] });
        if (!result.ok) return result;
      }
      return { ok: true };
    });
  };

  const setEmail = (kind: EmailAlertKind, on: boolean) => {
    const show = (email: boolean) => (s: NonNullable<typeof data>) => ({
      ...s,
      alerts: { ...s.alerts, [kind]: { ...s.alerts[kind], email } },
    });
    save(show(on), show(!on), () => sendAlert({ kind, channel: "email", on }));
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

  const alertRows = (kinds: readonly AlertKind[]) =>
    data &&
    kinds.map((kind) => {
      const { phone, web } = data.alerts[kind];
      const onWeb = web && data.canPushToWeb;
      return (
        <ChoiceRow<Place>
          key={kind}
          title={ALERT_LABEL[kind]}
          none="Off"
          value={phone ? (onWeb ? "both" : "phone") : onWeb ? "web" : null}
          choices={data.canPushToWeb ? PLACES : PHONE_ONLY}
          onChange={(place) => setAlert(kind, place)}
        />
      );
    });

  const emailRows = (kinds: readonly AlertKind[]) =>
    data &&
    kinds
      .filter(isEmailAlert)
      .map((kind) => (
        <Switch
          key={kind}
          label={ALERT_LABEL[kind]}
          value={data.alerts[kind].email}
          onValueChange={(on) => setEmail(kind, on)}
        />
      ));

  return (
    <SettingsForm>
      <FieldGroup.Section>
        <ListItem
          onPress={status ? changePermission : undefined}
          trailing={
            <Detail
              value={status && PERMISSION[status].value}
              isExternal={status !== "undetermined"}
            />
          }
        >
          Allow on this phone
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
            {alertRows(ORDER_ALERTS)}
          </FieldGroup.Section>

          {data.isMaker ? (
            <FieldGroup.Section title="Your print jobs">
              {alertRows(JOB_ALERTS)}
            </FieldGroup.Section>
          ) : null}

          {data.canEmail ? (
            <FieldGroup.Section title="Emails">
              {emailRows(ORDER_ALERTS)}
              {data.isMaker ? emailRows(JOB_ALERTS) : null}
            </FieldGroup.Section>
          ) : null}

          <FieldGroup.Section title="Quiet hours">
            <Switch
              label="No sounds overnight"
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
          </FieldGroup.Section>
        </>
      )}
    </SettingsForm>
  );
}
