import { FieldGroup, ListItem, Switch, Text } from "@expo/ui";
import { saveFailed } from "@mobile/components/maker-setup";
import {
  loadingRow,
  logInRow,
  RowAction,
  SettingsForm,
  useSave,
} from "@mobile/components/settings";
import { authClient } from "@mobile/lib/auth-client";
import { useTRPC, useTRPCClient } from "@mobile/lib/trpc";
import { useMutation, useQuery } from "@tanstack/react-query";
import { formatDay } from "@web/lib/format";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useThemeColor } from "heroui-native";
import { useTransition } from "react";
import { Alert } from "react-native";

export default function PrivacySettingsScreen() {
  const link = useThemeColor("link");
  const loggedIn = !!authClient.useSession().data?.user;
  if (!loggedIn) {
    return (
      <SettingsForm>
        <FieldGroup.Section>{logInRow(link)}</FieldGroup.Section>
      </SettingsForm>
    );
  }
  return <PrivacySettings />;
}

function PrivacySettings() {
  const trpc = useTRPC();
  const client = useTRPCClient();
  const link = useThemeColor("link");
  // Apart from useQuery, or TypeScript loses the type of the answer.
  const seenOptions = trpc.settings.privacy.whatOthersSee.queryOptions();
  const seen = useQuery(seenOptions);
  const blocked = useQuery(trpc.settings.privacy.blockedPeople.queryOptions());
  const usage = useQuery(trpc.settings.privacy.shareUsage.queryOptions());
  const saveBlocked = useSave(trpc.settings.privacy.blockedPeople.queryKey());
  const saveUsage = useSave(trpc.settings.privacy.shareUsage.queryKey());
  const { mutateAsync: unblock } = useMutation(
    trpc.settings.privacy.unblock.mutationOptions(),
  );
  const { mutateAsync: setShareUsage } = useMutation(
    trpc.settings.privacy.setShareUsage.mutationOptions({
      // One at a time, so quick changes are saved in the order they were made.
      scope: { id: "settings.privacy" },
    }),
  );
  const [isPending, startTransition] = useTransition();

  const confirmUnblock = (person: { id: string; name: string }) =>
    Alert.alert(
      `Unblock ${person.name}?`,
      "They can send you requests, accept yours and message you again.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Unblock",
          onPress: () => {
            const before = blocked.data ?? [];
            saveBlocked(
              (people) => people.filter((p) => p.id !== person.id),
              () => before,
              () => unblock({ userId: person.id }),
            );
          },
        },
      ],
    );

  const download = () =>
    startTransition(async () => {
      try {
        const data = await client.settings.privacy.exportData.query();
        const file = new File(Paths.cache, "tinkroo-my-data.json");
        file.create({ overwrite: true });
        file.write(JSON.stringify(data, null, 2));
        await Sharing.shareAsync(file.uri, {
          dialogTitle: "Download your data",
        });
      } catch (error) {
        saveFailed(error, "Couldn't get your data");
      }
    });

  const { data: others } = seen;

  return (
    <SettingsForm>
      <FieldGroup.Section title="What others see">
        {others ? (
          <ListItem
            supportingText={`Your area${others.area ? ` (${others.area})` : ""} and how far away you are. Once they accept, your name (${others.name}). Never your email or postal code.`}
          >
            Makers see
          </ListItem>
        ) : (
          loadingRow(seen, link)
        )}
        {others?.maker ? (
          <ListItem
            supportingText={`Your names (${others.maker.displayName} and ${others.name}), area${others.maker.area ? ` (${others.maker.area})` : ""}, experience, hours, printers and colours. Your pickup postal code only after you accept their order.`}
          >
            Customers see
          </ListItem>
        ) : null}
      </FieldGroup.Section>

      <FieldGroup.Section title="Blocked people">
        {!blocked.data ? (
          loadingRow(blocked, link)
        ) : blocked.data.length === 0 ? (
          <ListItem>You haven't blocked anyone</ListItem>
        ) : (
          blocked.data.map((person) => (
            <ListItem
              key={person.id}
              supportingText={`Blocked ${formatDay(person.blockedAt)}`}
              trailing={<RowAction label="Unblock" />}
              onPress={() => confirmUnblock(person)}
            >
              {person.name}
            </ListItem>
          ))
        )}
        <FieldGroup.SectionFooter>
          <Text>
            Blocked people can't send you requests, accept yours or message you.
            Block someone from their chat.
          </Text>
        </FieldGroup.SectionFooter>
      </FieldGroup.Section>

      <FieldGroup.Section title="Your data">
        {usage.data === undefined ? (
          loadingRow(usage, link)
        ) : (
          <Switch
            label="Help improve Tinkroo"
            value={usage.data}
            onValueChange={(on) =>
              saveUsage(
                () => on,
                () => !on,
                () => setShareUsage({ on }),
              )
            }
          />
        )}
        <FieldGroup.SectionFooter>
          <Text>
            Shares which pages and buttons you use on the Tinkroo website, so we
            can make it better. We never sell it.
          </Text>
        </FieldGroup.SectionFooter>
      </FieldGroup.Section>

      <FieldGroup.Section>
        <ListItem onPress={isPending ? undefined : download}>
          <Text textStyle={{ color: link }}>
            {isPending ? "Getting your data…" : "Download your data"}
          </Text>
        </ListItem>
        <FieldGroup.SectionFooter>
          <Text>
            Your orders, chats, saved models, payments and settings in one file.
            Photos and model files aren't included.
          </Text>
        </FieldGroup.SectionFooter>
      </FieldGroup.Section>
    </SettingsForm>
  );
}
