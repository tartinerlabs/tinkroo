import { useMakerMode } from "@mobile/components/account-button";
import { useCart } from "@mobile/data/store";
import { MODE_HOME } from "@mobile/lib/mode";
import { useTRPC } from "@mobile/lib/trpc";
import { useQuery } from "@tanstack/react-query";
import { router, usePathname } from "expo-router";
import { NativeTabs } from "expo-router/native-tabs";
import { useThemeColor } from "heroui-native";
import { useEffect } from "react";
import { Platform } from "react-native";

const MAKER_TABS = ["/requests", "/jobs"];

export default function TabsLayout() {
  const { lines } = useCart();
  // Orange marks the current tab; ink stays for buttons and selection.
  const [tint, muted, background, defaultColor] = useThemeColor([
    "link",
    "muted",
    "background",
    "default",
  ]);
  // Shopping and Maker mode each show their own tabs. Maker mode is for
  // Makers only: set up, whether or not they're taking requests.
  const { isMaker, mode, ready } = useMakerMode();
  const maker = mode === "maker";
  const pathname = usePathname();
  // On another mode's tab (e.g. opened in Maker mode, then logged out):
  // go to this mode's first tab.
  const onMakerTab = MAKER_TABS.some((tab) => pathname.startsWith(tab));
  const wrongTab =
    ready &&
    (maker
      ? ["/home", "/cart", "/orders"].some((tab) => pathname.startsWith(tab))
      : onMakerTab);
  useEffect(() => {
    if (wrongTab) router.navigate(MODE_HOME[mode]);
  }, [wrongTab, mode]);
  const trpc = useTRPC();
  const { data: counts } = useQuery({
    ...trpc.maker.counts.queryOptions(),
    enabled: isMaker,
  });

  return (
    <NativeTabs
      tintColor={tint}
      // Android's tab bar otherwise takes Material's baseline palette: a
      // lavender bar and selection pill.
      {...(Platform.OS === "android" && {
        backgroundColor: background,
        indicatorColor: defaultColor,
        rippleColor: defaultColor,
        iconColor: { default: muted, selected: tint },
      })}
    >
      <NativeTabs.Trigger name="home" hidden={maker}>
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: "house", selected: "house.fill" }}
          md="home"
        />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="cart" hidden={maker}>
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
      <NativeTabs.Trigger name="orders" hidden={maker}>
        <NativeTabs.Trigger.Label>Orders</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: "shippingbox", selected: "shippingbox.fill" }}
          md="package_2"
        />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="requests" hidden={!maker}>
        <NativeTabs.Trigger.Label>Requests</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: "tray", selected: "tray.fill" }}
          md="inbox"
        />
        {counts && counts.requests > 0 && (
          <NativeTabs.Trigger.Badge>
            {String(counts.requests)}
          </NativeTabs.Trigger.Badge>
        )}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="jobs" hidden={!maker}>
        <NativeTabs.Trigger.Label>Jobs</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: "printer", selected: "printer.fill" }}
          md="print"
        />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
