import { Stack } from "expo-router";

export const unstable_settings = { anchor: "index" };

// Maker mode's first tab: requests from customers near the Maker.
export default function RequestsLayout() {
  return (
    <Stack screenOptions={{ headerShadowVisible: false }}>
      <Stack.Screen
        name="index"
        options={{ title: "Requests", headerLargeTitle: true }}
      />
      <Stack.Screen name="[requestId]" options={{ title: "Request" }} />
    </Stack>
  );
}
