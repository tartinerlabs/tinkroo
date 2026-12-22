import { FieldGroup, Text, TextInput, useNativeState } from "@expo/ui";
import { useFieldStyle } from "@mobile/components/field-style";
import {
  notSaved,
  SaveToolbar,
  SetupFallback,
  saveFailed,
} from "@mobile/components/maker-setup";
import { SettingsForm } from "@mobile/components/settings";
import { useTRPC } from "@mobile/lib/trpc";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FIRST_MESSAGE_MAX } from "@web/lib/data/settings/choices";
import { router } from "expo-router";
import { useThemeColor } from "heroui-native";
import { useState, useTransition } from "react";

export default function FirstMessageScreen() {
  const trpc = useTRPC();
  const settings = useQuery(trpc.settings.requests.get.queryOptions());
  if (!settings.data)
    return (
      <SetupFallback setup={settings} title="Couldn’t load your message" />
    );
  return <MessageForm firstMessage={settings.data.firstMessage} />;
}

function MessageForm({ firstMessage }: { firstMessage: string }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const fieldStyle = useFieldStyle();
  const [accent, fieldForeground, fieldPlaceholder] = useThemeColor([
    "accent",
    "field-foreground",
    "field-placeholder",
  ]);
  const text = useNativeState(firstMessage);
  const [length, setLength] = useState(firstMessage.length);
  const [isPending, startTransition] = useTransition();
  const { mutateAsync: update } = useMutation(
    trpc.settings.requests.update.mutationOptions(),
  );
  const over = length - FIRST_MESSAGE_MAX;

  const save = () =>
    startTransition(async () => {
      const message = text.get().trim();
      try {
        const result = await update({ firstMessage: message });
        if (!result.ok) {
          notSaved(result.error);
          return;
        }
        queryClient.setQueryData(
          trpc.settings.requests.get.queryKey(),
          (settings) => settings && { ...settings, firstMessage: message },
        );
        router.back();
      } catch (error) {
        saveFailed(error);
      }
    });

  return (
    <>
      <SaveToolbar onPress={save} disabled={isPending || over > 0} />
      <SettingsForm>
        <FieldGroup.Section>
          <TextInput
            value={text}
            multiline
            numberOfLines={6}
            placeholder="For example: Thanks for choosing me! I'll message you when it's printing."
            accessibilityLabel="First message to the customer"
            onChangeText={(value) => setLength(value.trim().length)}
            placeholderTextColor={fieldPlaceholder}
            selectionColor={accent}
            cursorColor={accent}
            style={fieldStyle}
            textStyle={{ color: fieldForeground }}
          />
          <FieldGroup.SectionFooter>
            <Text>
              {over > 0
                ? `Keep the message to ${FIRST_MESSAGE_MAX} characters. Yours is ${over} too long.`
                : "Sent to the chat for you when you accept. Leave it empty to send nothing."}
            </Text>
          </FieldGroup.SectionFooter>
        </FieldGroup.Section>
      </SettingsForm>
    </>
  );
}
