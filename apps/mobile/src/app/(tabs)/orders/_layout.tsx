import { Stack } from "expo-router";

export const unstable_settings = { anchor: "index" };

// Each tab root puts its own header items (account) in a Stack.Toolbar.
export default function OrdersLayout() {
  return (
    <Stack screenOptions={{ headerShadowVisible: false }}>
      <Stack.Screen
        name="index"
        options={{ title: "Orders", headerLargeTitle: true }}
      />
      <Stack.Screen name="[orderId]" options={{ title: "Order" }} />
      <Stack.Screen name="choose-owners" options={{ title: "Choose makers" }} />
      <Stack.Screen name="chat/[orderId]" options={{ title: "Chat" }} />
      {/* The screen shows "Pick another time" as its own heading. */}
      <Stack.Screen name="reschedule/[orderId]" options={{ title: "" }} />
    </Stack>
  );
}
