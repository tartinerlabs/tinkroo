import { Image } from "expo-image";
import { SymbolView } from "expo-symbols";
import { useThemeColor } from "heroui-native";
import { View } from "react-native";

/**
 * Links to customers' own photos are signed again on every fetch and expire.
 * Without the signature as part of the key, the photo is loaded only once.
 */
const toSource = (image: string) =>
  image.includes("X-Amz-Signature=")
    ? { uri: image, cacheKey: image.split("?")[0] }
    : image;

/**
 * Model preview: a mock photo for now, or a colour swatch with a link symbol
 * when there is none (models saved from a link have no photo). `kind="file"`
 * shows a document symbol instead, for models uploaded from Files.
 * Pass `size="fill"` for a square that fills its column (the Saved grid).
 */
export function ModelTile({
  image,
  hex,
  size = 56,
  kind = "link",
}: {
  image?: string;
  hex: string;
  size?: number | "fill";
  kind?: "link" | "file";
}) {
  const muted = useThemeColor("muted");
  const fill = size === "fill";

  return (
    <View
      accessible={false}
      className={`items-center justify-center overflow-hidden border border-border ${fill ? "aspect-square w-full rounded-2xl" : size >= 96 ? "rounded-2xl" : "rounded-xl"}`}
      style={[
        fill ? null : { width: size, height: size },
        // The model's own filament colour (data, not a theme colour).
        { backgroundColor: hex },
      ]}
    >
      {image ? (
        <Image
          source={toSource(image)}
          accessible={false}
          contentFit="cover"
          transition={150}
          style={{ width: "100%", height: "100%" }}
        />
      ) : (
        <SymbolView
          name={
            kind === "file"
              ? { ios: "doc", android: "description" }
              : { ios: "link", android: "link" }
          }
          size={fill ? 32 : Math.max(14, Math.round(size * 0.3))}
          tintColor={muted}
          accessible={false}
        />
      )}
    </View>
  );
}
