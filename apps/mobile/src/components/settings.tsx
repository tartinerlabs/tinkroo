import { FieldGroup, ListItem, Text } from "@expo/ui";
import { scrollContentBackground } from "@expo/ui/swift-ui/modifiers";
import { Host, rowView } from "@mobile/components/host";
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

/** A row's current value and, on iOS, the arrow for what tapping opens. */
export function Detail({
  value,
  isExternal = false,
}: {
  value?: string;
  /** Leaves the app, e.g. for the phone's Settings. */
  isExternal?: boolean;
}) {
  const muted = useThemeColor("muted");

  return rowView(
    Platform.OS === "ios" || value ? (
      <View className="flex-row items-center gap-2">
        {value ? (
          <Typography color="muted" style={{ fontVariant: ["tabular-nums"] }}>
            {value}
          </Typography>
        ) : null}
        {Platform.OS === "ios" ? (
          <SymbolView
            name={isExternal ? "arrow.up.right" : "chevron.right"}
            size={13}
            weight="semibold"
            tintColor={muted}
          />
        ) : null}
      </View>
    ) : undefined,
  );
}

/** A tick and a word at the end of a row that's in order, e.g. "Connected". */
export function StatusMark({ children }: { children: string }) {
  const success = useThemeColor("success-soft-foreground");
  return rowView(
    <View className="flex-row items-center gap-1">
      <SymbolView
        name={{ ios: "checkmark", android: "check" }}
        size={13}
        weight="semibold"
        tintColor={success}
      />
      <Typography style={{ color: success }}>{children}</Typography>
    </View>,
  );
}

/** The text under a row's title. ListItem's own comes out black on iOS. */
export function Supporting({ children }: { children: string }) {
  const muted = useThemeColor("muted");
  return <Text textStyle={{ color: muted, fontSize: 15 }}>{children}</Text>;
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
  return rowView(
    busy ? (
      <ActivityIndicator accessibilityLabel="Saving" />
    ) : (
      <Typography style={{ color: link }}>{label}</Typography>
    ),
  );
}

/** Stands in for settings that are loading or couldn't load. */
export const loadingRow = (
  query: { isPending: boolean; isFetching: boolean; refetch: () => unknown },
  color: string,
) =>
  query.isPending ? (
    // Plain text, not a ListItem: the loaded row then takes its place. Android
    // doesn't draw the parts that a ListItem already on screen is given later.
    <Text>Loading…</Text>
  ) : (
    <ListItem
      supportingText={
        <Supporting>
          Couldn't load these settings. Check your connection.
        </Supporting>
      }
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
