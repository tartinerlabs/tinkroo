import { Stack } from "expo-router";

export const unstable_settings = { anchor: "index" };

// Maker mode: accepted jobs, from printing to handover.
export default function JobsLayout() {
  return (
    <Stack screenOptions={{ headerShadowVisible: false }}>
      <Stack.Screen
        name="index"
        options={{ title: "Jobs", headerLargeTitle: true }}
      />
      <Stack.Screen name="[jobId]" options={{ title: "Job" }} />
      <Stack.Screen name="chat/[jobId]" options={{ title: "Chat" }} />
    </Stack>
  );
}
