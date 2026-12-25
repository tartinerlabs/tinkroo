import type { PaymentSheet } from "@stripe/stripe-react-native";
import { useThemeColor } from "heroui-native";
import { Platform } from "react-native";

/**
 * Stripe's sheet in our colours, read from the theme so both always match.
 * The green Link button is Stripe's own and can't be changed.
 */
export function usePaymentSheetAppearance(): PaymentSheet.AppearanceParams {
  const [
    overlay,
    foreground,
    surface,
    divider,
    fieldBorder,
    muted,
    link,
    accent,
    accentForeground,
    success,
    successForeground,
    danger,
  ] = useThemeColor([
    "overlay",
    "overlay-foreground",
    "surface-secondary",
    "surface-tertiary",
    "field-border",
    "muted",
    "link",
    "accent",
    "accent-foreground",
    "success",
    "success-foreground",
    "danger",
  ]);

  return {
    // iOS 26 and later: the system's own corners, as on our native buttons.
    // Setting `shapes` on iOS would undo it. Fields have no outline there, so
    // `componentBorder` only shows on the checkbox.
    applyLiquidGlass: true,
    ...(Platform.OS === "android" && { shapes: { borderRadius: 12 } }),
    colors: {
      primary: link,
      background: overlay,
      componentBackground: surface,
      componentBorder: fieldBorder,
      componentDivider: divider,
      primaryText: foreground,
      secondaryText: muted,
      componentText: foreground,
      placeholderText: muted,
      icon: muted,
      error: danger,
    },
    primaryButton: {
      colors: {
        background: accent,
        text: accentForeground,
        successBackgroundColor: success,
        successTextColor: successForeground,
      },
      shapes: { borderRadius: 25, borderWidth: 0, height: 50 },
    },
  };
}
