import { Stack } from "expo-router";

// A screen opened straight from elsewhere in the app keeps Settings underneath.
export const unstable_settings = { anchor: "index" };

/** Settings: the list of sections, then one screen for each. */
export default function SettingsLayout() {
  return (
    <Stack
      screenOptions={{
        headerShadowVisible: false,
        headerBackButtonDisplayMode: "minimal",
      }}
    >
      <Stack.Screen name="index" options={{ title: "Settings" }} />
      <Stack.Screen name="account" options={{ title: "Account" }} />
      <Stack.Screen name="name" options={{ title: "Name" }} />
      <Stack.Screen name="notifications" options={{ title: "Notifications" }} />
      <Stack.Screen name="privacy" options={{ title: "Privacy and safety" }} />
      <Stack.Screen name="ordering" options={{ title: "Ordering" }} />
      <Stack.Screen
        name="payments"
        options={{ title: "Payments and receipts" }}
      />
      <Stack.Screen name="requests" options={{ title: "Print requests" }} />
      <Stack.Screen name="first-message" options={{ title: "First message" }} />
      <Stack.Screen name="payouts" options={{ title: "Payouts" }} />
      <Stack.Screen name="statement/[month]" options={{ title: "Statement" }} />
      <Stack.Screen name="help" options={{ title: "Help and legal" }} />
      <Stack.Screen name="guides" options={{ title: "Guides" }} />
    </Stack>
  );
}
