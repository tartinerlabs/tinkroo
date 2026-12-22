import { FieldGroup, Text, TextInput, useNativeState } from "@expo/ui";
import { useFieldStyle } from "@mobile/components/field-style";
import {
  notSaved,
  SaveToolbar,
  saveFailed,
} from "@mobile/components/maker-setup";
import { SettingsForm } from "@mobile/components/settings";
import { authClient } from "@mobile/lib/auth-client";
import { useTRPC } from "@mobile/lib/trpc";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useThemeColor } from "heroui-native";
import { useState, useTransition } from "react";

export default function NameScreen() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const fieldStyle = useFieldStyle();
  const [accent, fieldForeground, fieldPlaceholder] = useThemeColor([
    "accent",
    "field-foreground",
    "field-placeholder",
  ]);
  const { data, refetch: refetchSession } = authClient.useSession();
  const saved = data?.user?.name ?? "";
  const name = useNativeState(saved);
  /** False while the field is blank, so Save waits for a name. */
  const [hasText, setHasText] = useState(saved.length > 0);
  const [isPending, startTransition] = useTransition();
  const { mutateAsync: changeName } = useMutation(
    trpc.settings.account.changeName.mutationOptions(),
  );

  const save = () =>
    startTransition(async () => {
      if (!name.get().trim()) return;
      try {
        const result = await changeName({ name: name.get() });
        if (!result.ok) {
          notSaved(result.error);
          return;
        }
        // The session cookie holds the old name for up to 30 minutes.
        await refetchSession({ query: { disableCookieCache: true } });
        queryClient.invalidateQueries(
          trpc.settings.privacy.whatOthersSee.queryFilter(),
        );
        router.back();
      } catch (error) {
        saveFailed(error);
      }
    });

  return (
    <>
      <SaveToolbar onPress={save} disabled={isPending || !hasText} />
      <SettingsForm>
        <FieldGroup.Section>
          <TextInput
            autoFocus
            value={name}
            autoCapitalize="words"
            autoCorrect={false}
            returnKeyType="done"
            placeholder="Your name"
            accessibilityLabel="Your name"
            onChangeText={(text) => setHasText(text.trim().length > 0)}
            onSubmitEditing={save}
            placeholderTextColor={fieldPlaceholder}
            selectionColor={accent}
            cursorColor={accent}
            style={fieldStyle}
            textStyle={{ color: fieldForeground }}
          />
          <FieldGroup.SectionFooter>
            <Text>
              Once a Maker accepts, they see your name with only the first
              letter of your last name.
            </Text>
          </FieldGroup.SectionFooter>
        </FieldGroup.Section>
      </SettingsForm>
    </>
  );
}
