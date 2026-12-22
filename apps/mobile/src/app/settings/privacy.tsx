import { FieldGroup, ListItem, Text } from "@expo/ui";
import { saveFailed } from "@mobile/components/maker-setup";
import {
  loadingRow,
  logInRow,
  RowAction,
  SettingsForm,
  Supporting,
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
  const saveBlocked = useSave(trpc.settings.privacy.blockedPeople.queryKey());
  const { mutateAsync: unblock } = useMutation(
    trpc.settings.privacy.unblock.mutationOptions(),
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
            supportingText={
              <Supporting>{`${[others.area, "how far away you are"].filter(Boolean).join(" and ")}. Once they accept, ${others.name}. Never your email or postal code.`}</Supporting>
            }
          >
            Makers see
          </ListItem>
        ) : (
          loadingRow(seen, link)
        )}
        {others?.maker ? (
          <ListItem
            supportingText={
              <Supporting>{`${others.maker.displayName}, ${others.name}, your area, experience, hours, printers and colours. Your postal code only after you accept.`}</Supporting>
            }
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
              supportingText={
                <Supporting>{`Blocked ${formatDay(person.blockedAt)}`}</Supporting>
              }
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
        <ListItem onPress={isPending ? undefined : download}>
          <Text textStyle={{ color: link }}>
            {isPending ? "Getting your data…" : "Download your data"}
          </Text>
        </ListItem>
        <FieldGroup.SectionFooter>
          <Text>Orders, chats, saved models and payments, in one file.</Text>
        </FieldGroup.SectionFooter>
      </FieldGroup.Section>
    </SettingsForm>
  );
}
