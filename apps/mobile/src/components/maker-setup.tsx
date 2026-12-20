import { Button, Host } from "@expo/ui";
import { controlSize } from "@expo/ui/swift-ui/modifiers";
import { useTRPC } from "@mobile/lib/trpc";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { isTRPCClientError } from "@trpc/client";
import { type Href, router, Stack } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useThemeColor } from "heroui-native";
import { EmptyState } from "heroui-native-pro";
import {
  ActivityIndicator,
  Alert,
  Platform,
  ScrollView,
  View,
} from "react-native";

// Shared by the Maker setup screens in app/maker-setup. The same five steps
// and copy as the web's /maker/onboarding, saved through trpc.maker.*.

export const SETUP_STEPS = [
  "profile",
  "printers",
  "filament",
  "pickup",
  "prices",
] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];

export const STEP_COPY: Record<
  SetupStep,
  { title: string; help: string; active: string }
> = {
  profile: {
    title: "About you",
    help: "Your name, experience and hours.",
    active:
      "Customers see your name, experience and hours. Your business details and phone stay with Tinkroo.",
  },
  printers: {
    title: "Your printers",
    help: "Each printer's size and a photo of it. We use the size to send you only models that fit.",
    active:
      "Add every printer you'll use, with a photo of each. A request comes to you if it fits any one of them.",
  },
  filament: {
    title: "Filament in stock",
    help: "Materials and colours you have on the shelf now.",
    active:
      "You'll only get requests for materials and colours you have now. Update this when a spool runs out.",
  },
  pickup: {
    title: "Pickup area",
    help: "Where customers collect from you.",
    active:
      "Customers collect from you in person. We use this to sort you by distance.",
  },
  prices: {
    title: "Your prices",
    help: "Your guide when you price an order. Customers only see the one total you give.",
    active:
      "Your guide when you price an order. Customers don't see these rates, only the one total you give when you accept.",
  },
};

export const STEP_HREF: Record<SetupStep, Href> = {
  profile: "/maker-setup/profile",
  printers: "/maker-setup/printers",
  filament: "/maker-setup/filament",
  pickup: "/maker-setup/pickup",
  prices: "/maker-setup/prices",
};

/** Everything the setup screens show, from one cached query. */
export function useMakerSetup(enabled = true) {
  const trpc = useTRPC();
  return useQuery({ ...trpc.maker.setup.queryOptions(), enabled });
}

export type MakerSetup = NonNullable<ReturnType<typeof useMakerSetup>["data"]>;

/**
 * After a step saves: refresh the setup, then go to the next step still to
 * do, or back to the overview, as the web does.
 */
export function useAfterSave() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return async (step: SetupStep) => {
    const queryKey = trpc.maker.setup.queryKey();
    await queryClient.invalidateQueries({ queryKey });
    const state = queryClient.getQueryData(queryKey)?.state;
    const next = SETUP_STEPS.find((s) => s !== step && state && !state[s]);
    if (next) router.replace(STEP_HREF[next]);
    else router.back();
  };
}

/** Shows a step's save error the way the web's "Not saved" alert does. */
export const notSaved = (message: string) => Alert.alert("Not saved", message);

/**
 * Shows why a save threw: logged out (with Log in), the server turned it
 * down, or no connection.
 */
export function saveFailed(error: unknown, title = "Not saved") {
  const code = isTRPCClientError(error) ? error.data?.code : undefined;
  if (code === "UNAUTHORIZED") {
    Alert.alert(title, "You've been logged out. Log in and try again.", [
      { text: "Not now", style: "cancel" },
      { text: "Log in", onPress: () => router.push("/login") },
    ]);
    return;
  }
  Alert.alert(
    title,
    code
      ? "Something went wrong on our side. Check what you entered and try again."
      : "Check your connection and try again.",
  );
}

/** A typed number, or undefined when the field is empty or not a number. */
export function toNumber(text: string) {
  const trimmed = text.trim().replace(",", ".");
  if (!trimmed) return undefined;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : undefined;
}

/** "Save" on the right of the header, off while saving. */
export function SaveToolbar({
  onPress,
  disabled,
  label = "Save",
}: {
  onPress: () => void;
  disabled: boolean;
  label?: string;
}) {
  return (
    <Stack.Toolbar placement="right">
      <Stack.Toolbar.Button
        variant="done"
        disabled={disabled}
        onPress={onPress}
      >
        {label}
      </Stack.Toolbar.Button>
    </Stack.Toolbar>
  );
}

/** Loading, or the setup couldn't load (with Try again). */
export function SetupFallback({
  setup,
}: {
  /** The setup query, or another the screen waits for. */
  setup: { isPending: boolean; isFetching: boolean; refetch: () => unknown };
}) {
  const [accent, muted] = useThemeColor(["accent", "muted"]);

  if (setup.isPending) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator accessibilityLabel="Loading your setup" />
      </View>
    );
  }

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      className="bg-background"
      contentContainerClassName="w-full max-w-2xl self-center p-4 pt-8"
    >
      <EmptyState>
        <EmptyState.Header>
          <EmptyState.Media variant="icon">
            <SymbolView
              name={{ ios: "wifi.exclamationmark", android: "wifi_off" }}
              size={26}
              tintColor={muted}
            />
          </EmptyState.Media>
          <EmptyState.Title className="font-semibold">
            Couldn’t load your setup
          </EmptyState.Title>
          <EmptyState.Description>
            Check your connection and try again.
          </EmptyState.Description>
        </EmptyState.Header>
        <EmptyState.Content>
          <Host matchContents seedColor={accent}>
            <Button
              variant="filled"
              label="Try again"
              disabled={setup.isFetching}
              onPress={() => setup.refetch()}
              modifiers={Platform.OS === "ios" ? [controlSize("large")] : []}
            />
          </Host>
        </EmptyState.Content>
      </EmptyState>
    </ScrollView>
  );
}
