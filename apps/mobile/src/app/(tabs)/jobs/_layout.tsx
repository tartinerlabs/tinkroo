import { Stack } from "expo-router";

// The Maker side: requests to accept and jobs to print, as on the web.
export default function JobsLayout() {
  return (
    <Stack>
      <Stack.Screen
        name="index"
        options={{ title: "Jobs", headerLargeTitle: true }}
      />
      <Stack.Screen name="request/[requestId]" options={{ title: "Request" }} />
      <Stack.Screen name="[jobId]" options={{ title: "Job" }} />
      <Stack.Screen name="chat/[jobId]" options={{ title: "Chat" }} />
    </Stack>
  );
}
