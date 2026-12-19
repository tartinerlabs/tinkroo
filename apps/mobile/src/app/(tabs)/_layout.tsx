import { useMakerSetup } from "@mobile/components/maker-setup";
import { useCart } from "@mobile/data/store";
import { authClient } from "@mobile/lib/auth-client";
import { useTRPC } from "@mobile/lib/trpc";
import { useQuery } from "@tanstack/react-query";
import { NativeTabs } from "expo-router/native-tabs";
import { useThemeColor } from "heroui-native";

export default function TabsLayout() {
  const { lines } = useCart();
  // Orange marks the current tab; ink stays for buttons and selection.
  const tint = useThemeColor("link");
  // Jobs is for Makers only: set up, whether or not they're taking requests.
  const loggedIn = !!authClient.useSession().data?.user;
  const makerState = useMakerSetup(loggedIn).data?.state;
  const isMaker = !!(makerState?.canGoLive || makerState?.acceptingJobs);
  const trpc = useTRPC();
  const { data: counts } = useQuery({
    ...trpc.maker.counts.queryOptions(),
    enabled: isMaker,
  });

  return (
    <NativeTabs tintColor={tint}>
      <NativeTabs.Trigger name="saved">
        <NativeTabs.Trigger.Label>Saved</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: "bookmark", selected: "bookmark.fill" }}
          md="bookmark"
        />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="cart">
        <NativeTabs.Trigger.Label>Cart</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: "cart", selected: "cart.fill" }}
          md="shopping_cart"
        />
        {lines.length > 0 && (
          <NativeTabs.Trigger.Badge>
            {String(lines.length)}
          </NativeTabs.Trigger.Badge>
        )}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="orders">
        <NativeTabs.Trigger.Label>Orders</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: "shippingbox", selected: "shippingbox.fill" }}
          md="package_2"
        />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="jobs" hidden={!isMaker}>
        <NativeTabs.Trigger.Label>Jobs</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: "printer", selected: "printer.fill" }}
          md="print"
        />
        {counts && counts.requests > 0 && (
          <NativeTabs.Trigger.Badge>
            {String(counts.requests)}
          </NativeTabs.Trigger.Badge>
        )}
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
