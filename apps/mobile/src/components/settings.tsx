import { FieldGroup, ListItem, Text } from "@expo/ui";
import { scrollContentBackground } from "@expo/ui/swift-ui/modifiers";
import { Host } from "@mobile/components/host";
import { notSaved, saveFailed } from "@mobile/components/maker-setup";
import {
  type DataTag,
  type QueryKey,
  useQueryClient,
} from "@tanstack/react-query";
import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import { Typography, useThemeColor } from "heroui-native";
import type { ReactNode } from "react";
import { ActivityIndicator, Platform, View } from "react-native";

// Shared by the Settings screens in app/settings.

/** A row's current value and, on iOS, the disclosure chevron. */
export function Detail({ value }: { value?: string }) {
  const muted = useThemeColor("muted");

  return (
    <View className="flex-row items-center gap-2">
      {value ? (
        <Typography color="muted" style={{ fontVariant: ["tabular-nums"] }}>
          {value}
        </Typography>
      ) : null}
      {Platform.OS === "ios" ? (
        <SymbolView
          name={{ ios: "chevron.right", android: "chevron_right" }}
          size={13}
          weight="semibold"
          tintColor={muted}
        />
      ) : null}
    </View>
  );
}

/** The grouped list each Settings screen is made of. */
export function SettingsForm({ children }: { children: ReactNode }) {
  const [accent, background] = useThemeColor(["accent", "background"]);
  return (
    <Host seedColor={accent} style={{ flex: 1 }}>
      <FieldGroup
        style={{ backgroundColor: background }}
        modifiers={
          Platform.OS === "ios"
            ? [scrollContentBackground("hidden")]
            : undefined
        }
      >
        {children}
      </FieldGroup>
    </Host>
  );
}

// These return a ListItem rather than being components: on Android, a section
// only draws a row properly when the ListItem is its direct child.

export const logInRow = (color: string) => (
  <ListItem onPress={() => router.push("/login")}>
    <Text textStyle={{ color }}>Log in</Text>
  </ListItem>
);

/** What tapping a row does, in the link colour, e.g. "Remove". */
export function RowAction({
  label,
  busy = false,
}: {
  label: string;
  busy?: boolean;
}) {
  const link = useThemeColor("link");
  return busy ? (
    <ActivityIndicator accessibilityLabel="Saving" />
  ) : (
    <Typography style={{ color: link }}>{label}</Typography>
  );
}

/** Stands in for settings that are loading or couldn't load. */
export const loadingRow = (
  query: { isPending: boolean; isFetching: boolean; refetch: () => unknown },
  color: string,
) =>
  query.isPending ? (
    <ListItem>Loading…</ListItem>
  ) : (
    <ListItem
      supportingText="Couldn't load these settings. Check your connection."
      onPress={query.isFetching ? undefined : () => query.refetch()}
    >
      <Text textStyle={{ color }}>Try again</Text>
    </ListItem>
  );

type Result = { ok: true } | { ok: false; error: string };

/**
 * Saves a setting: shown at once in the cached query, and put back with a
 * message if it fails. Resolves to whether it saved.
 */
export function useSave<T>(queryKey: DataTag<QueryKey, T, unknown>) {
  const queryClient = useQueryClient();
  return async (
    apply: (settings: NonNullable<T>) => T,
    undo: (settings: NonNullable<T>) => T,
    send: () => Promise<Result>,
  ) => {
    const show = (change: typeof apply) =>
      queryClient.setQueryData<T>(queryKey as QueryKey, (settings) =>
        settings == null ? settings : change(settings),
      );
    const putBack = () => {
      show(undo);
      queryClient.invalidateQueries({ queryKey });
    };
    // A read already on its way would bring the old value back.
    await queryClient.cancelQueries({ queryKey });
    show(apply);
    try {
      const result = await send();
      if (!result.ok) {
        putBack();
        notSaved(result.error);
        return false;
      }
      // Again, in case an earlier change failed and was put back meanwhile.
      show(apply);
      return true;
    } catch (error) {
      putBack();
      saveFailed(error);
      return false;
    }
  };
}
