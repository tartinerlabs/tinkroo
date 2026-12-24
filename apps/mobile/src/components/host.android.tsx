import { RNHostView, type Host as UniversalHost } from "@expo/ui";
import { Host as ComposeHost } from "@expo/ui/jetpack-compose";
import { useThemeColor } from "heroui-native";
import type { ComponentProps, ReactElement } from "react";

/**
 * A React Native view at the start or end of a ListItem, such as an icon or a
 * value. iOS's ListItem hosts it by itself. Android's doesn't, and then the
 * view takes the whole row's width from the title, and the taps on it.
 *
 * Pass a view that comes and goes, such as a tick, as undefined while it's
 * gone: Android doesn't draw a part that is added to a ListItem later.
 */
export const rowView = (view?: ReactElement) => (
  <>{view ? <RNHostView matchContents>{view}</RNHostView> : null}</>
);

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
