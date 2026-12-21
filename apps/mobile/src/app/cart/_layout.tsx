import { Stack } from "expo-router";

// Opening Choose Makers straight from Postal code keeps Cart underneath.
export const unstable_settings = { anchor: "index" };

/** The Cart sheet: Cart, then Choose Makers, with a Maker's details on top. */
export default function CartLayout() {
  return (
    <Stack screenOptions={{ headerShadowVisible: false }}>
      <Stack.Screen
        name="index"
        options={{ title: "Cart", headerLargeTitle: true }}
      />
      <Stack.Screen name="choose-owners" options={{ title: "Choose Makers" }} />
      <Stack.Screen
        name="maker/[makerId]"
        options={{
          presentation: "formSheet",
          headerShown: false,
          sheetAllowedDetents: [0.6, 1],
          sheetGrabberVisible: true,
        }}
      />
    </Stack>
  );
}
