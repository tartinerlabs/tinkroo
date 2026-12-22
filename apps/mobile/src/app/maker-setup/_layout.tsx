import { Stack } from "expo-router";

/** The Maker setup, presented from Settings. Requests and jobs are in the Jobs tab. */
export default function MakerSetupLayout() {
  return (
    <Stack screenOptions={{ headerShadowVisible: false }}>
      <Stack.Screen name="index" options={{ title: "Become a Maker" }} />
      <Stack.Screen name="profile" options={{ title: "About you" }} />
      <Stack.Screen name="printers" options={{ title: "Your printers" }} />
      <Stack.Screen name="printer/[printerId]" options={{ title: "Printer" }} />
      <Stack.Screen name="filament" options={{ title: "Filament in stock" }} />
      <Stack.Screen name="pickup" options={{ title: "Pickup area" }} />
      <Stack.Screen name="prices" options={{ title: "Your prices" }} />
    </Stack>
  );
}
