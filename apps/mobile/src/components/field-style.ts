import { useThemeColor } from "heroui-native";
import { Platform } from "react-native";
import { useCSSVariable } from "uniwind";

/**
 * The style for an Expo UI TextInput. Full width everywhere; on Android it
 * also draws the HeroUI field outline, because Compose's text field has no
 * edge of its own and would read as plain text. iOS fields get theirs from
 * textFieldStyle("roundedBorder") or the Form row they sit in.
 */
export function useFieldStyle() {
  const [background, border] = useThemeColor(["field", "field-border"]);
  const radius = useCSSVariable("--radius-field");
  if (Platform.OS !== "android") return { width: "100%" } as const;
  // Material's outlined field: 16 of padding, about 56 tall.
  return {
    width: "100%",
    backgroundColor: background,
    borderColor: border,
    borderWidth: 1,
    borderRadius: typeof radius === "number" ? radius : undefined,
    padding: 16,
  } as const;
}
