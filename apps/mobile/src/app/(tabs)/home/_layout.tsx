import { Stack } from "expo-router";

export const unstable_settings = { anchor: "index" };

// Saved lives under Home: its row on Home opens the full grid. Each screen
// puts its own header items (add, account) in a Stack.Toolbar.
export default function HomeLayout() {
  return (
    <Stack
      screenOptions={{ headerLargeTitle: true, headerShadowVisible: false }}
    >
      <Stack.Screen name="index" options={{ title: "Home" }} />
      <Stack.Screen name="saved" options={{ title: "Saved" }} />
    </Stack>
  );
}
