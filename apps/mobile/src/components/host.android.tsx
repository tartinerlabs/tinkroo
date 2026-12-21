import type { Host as UniversalHost } from "@expo/ui";
import { Host as ComposeHost } from "@expo/ui/jetpack-compose";
import { useThemeColor } from "heroui-native";
import type { ComponentProps } from "react";

/**
 * Expo UI's Host with HeroUI's colours. Compose builds a whole Material
 * palette from seedColor, which turned ink into brown buttons, peach fields
 * and olive menu highlights. Here seedColor stays the controls' main colour
 * and every other role comes from the theme.
 */
export function Host(props: ComponentProps<typeof UniversalHost>) {
  const [
    accent,
    accentForeground,
    background,
    foreground,
    surface,
    surfaceSecondary,
    overlay,
    muted,
    defaultColor,
    border,
    fieldBackground,
    fieldBorder,
    danger,
    dangerForeground,
  ] = useThemeColor([
    "accent",
    "accent-foreground",
    "background",
    "foreground",
    "surface",
    "surface-secondary",
    "overlay",
    "muted",
    "default",
    "border",
    "field",
    "field-border",
    "danger",
    "danger-foreground",
  ]);
  const primary = props.seedColor ?? accent;

  return (
    <ComposeHost
      {...(props as ComponentProps<typeof ComposeHost>)}
      colorOverrides={
        {
          primary,
          onPrimary: accentForeground,
          primaryContainer: defaultColor,
          onPrimaryContainer: foreground,
          secondary: primary,
          onSecondary: accentForeground,
          secondaryContainer: defaultColor,
          onSecondaryContainer: foreground,
          tertiary: primary,
          onTertiary: accentForeground,
          background,
          onBackground: foreground,
          surface,
          onSurface: foreground,
          surfaceVariant: defaultColor,
          onSurfaceVariant: muted,
          surfaceTint: surface,
          surfaceBright: surface,
          surfaceDim: surfaceSecondary,
          surfaceContainerLowest: surface,
          surfaceContainerLow: surface,
          surfaceContainer: overlay,
          surfaceContainerHigh: overlay,
          surfaceContainerHighest: fieldBackground,
          outline: fieldBorder,
          outlineVariant: border,
          error: danger,
          onError: dangerForeground,
        } as ComponentProps<typeof ComposeHost>["colorOverrides"]
      }
    />
  );
}
