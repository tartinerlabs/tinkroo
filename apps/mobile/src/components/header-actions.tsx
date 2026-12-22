import { router, Stack } from "expo-router";
import { SymbolView } from "expo-symbols";
import { Button, Menu, useThemeColor } from "heroui-native";
import type { ComponentProps } from "react";
import { Platform } from "react-native";

// Header items that work on both platforms. On Android, Stack.Toolbar.Button
// and Stack.Toolbar.Menu draw nothing without an image icon (text labels and
// SF Symbols are iOS-only), so these swap in HeroUI controls inside
// Stack.Toolbar.View, which Android does render.

/**
 * Leaves a sheet on iOS: "Cancel" stays text, for leaving without saving;
 * "Close" is the standard × symbol, as the HIG asks. "Back" is the back arrow,
 * for the first screen of a nested stack, which gets none of its own. Android
 * keeps its own Up arrow.
 */
export function CloseToolbar({
  label = "Cancel",
  onPress = () => router.back(),
}: {
  label?: "Cancel" | "Close" | "Back";
  onPress?: () => void;
}) {
  const link = useThemeColor("link");
  // Android's header already shows its Up arrow on these screens, and the
  // system back closes them, so there is nothing to add.
  if (Platform.OS === "android") return null;
  if (label !== "Cancel") {
    return (
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.Button
          icon={label === "Close" ? "xmark" : "chevron.backward"}
          accessibilityLabel={label}
          onPress={onPress}
        />
      </Stack.Toolbar>
    );
  }
  return (
    <Stack.Toolbar placement="left">
      <Stack.Toolbar.Button tintColor={link} onPress={onPress}>
        {label}
      </Stack.Toolbar.Button>
    </Stack.Toolbar>
  );
}

/**
 * The screen's main action on the right of the header ("Save", "Accept",
 * "Release"), off while it can't run: iOS's done button, or a filled HeroUI
 * button on Android.
 */
export function ActionToolbar({
  label,
  onPress,
  disabled,
}: {
  label: string;
  onPress: () => void;
  disabled: boolean;
}) {
  const link = useThemeColor("link");
  if (Platform.OS === "android") {
    return (
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.View>
          <Button size="sm" isDisabled={disabled} onPress={onPress}>
            {label}
          </Button>
        </Stack.Toolbar.View>
      </Stack.Toolbar>
    );
  }
  return (
    <Stack.Toolbar placement="right">
      <Stack.Toolbar.Button
        variant="done"
        tintColor={link}
        disabled={disabled}
        onPress={onPress}
      >
        {label}
      </Stack.Toolbar.Button>
    </Stack.Toolbar>
  );
}

type MenuItem = {
  label: string;
  /** SF Symbol for the iOS menu; Android's menu shows labels only. */
  icon: ComponentProps<typeof Stack.Toolbar.MenuAction>["icon"];
  onPress: () => void;
  destructive?: boolean;
  hidden?: boolean;
};

/**
 * A "more" menu on the right of the header: the native menu on iOS, and a
 * HeroUI menu behind Material's more (⋮) button on Android.
 */
export function MenuToolbar({
  accessibilityLabel,
  items,
}: {
  accessibilityLabel: string;
  items: MenuItem[];
}) {
  const [link, foreground] = useThemeColor(["link", "foreground"]);
  if (Platform.OS === "android") {
    // A plain headerRight, not Stack.Toolbar: on Android the toolbar also
    // fills the header's left side, which hides the back arrow and the title.
    return (
      <Stack.Screen
        options={{
          headerRight: () => (
            <Menu>
              <Menu.Trigger asChild>
                <Button
                  isIconOnly
                  variant="ghost"
                  accessibilityLabel={accessibilityLabel}
                >
                  <SymbolView
                    name={{ ios: "ellipsis", android: "more_vert" }}
                    size={24}
                    tintColor={foreground}
                  />
                </Button>
              </Menu.Trigger>
              <Menu.Portal>
                <Menu.Overlay />
                <Menu.Content presentation="popover" width={240}>
                  {items
                    .filter((item) => !item.hidden)
                    .map((item) => (
                      <Menu.Item
                        key={item.label}
                        variant={item.destructive ? "danger" : "default"}
                        onPress={item.onPress}
                      >
                        <Menu.ItemTitle>{item.label}</Menu.ItemTitle>
                      </Menu.Item>
                    ))}
                </Menu.Content>
              </Menu.Portal>
            </Menu>
          ),
        }}
      />
    );
  }
  return (
    <Stack.Toolbar placement="right">
      <Stack.Toolbar.Menu
        icon="ellipsis"
        tintColor={link}
        accessibilityLabel={accessibilityLabel}
      >
        {items.map((item) => (
          <Stack.Toolbar.MenuAction
            key={item.label}
            icon={item.icon}
            destructive={item.destructive}
            hidden={item.hidden}
            onPress={item.onPress}
          >
            {item.label}
          </Stack.Toolbar.MenuAction>
        ))}
      </Stack.Toolbar.Menu>
    </Stack.Toolbar>
  );
}
