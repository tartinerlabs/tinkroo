import { Button, Text } from "@expo/ui";
import {
  contentShape,
  controlSize,
  frame,
  shapes,
} from "@expo/ui/swift-ui/modifiers";
import { Host } from "@mobile/components/host";
import { ModelTile } from "@mobile/components/model-tile";
import { useSaved } from "@mobile/data/store";
import { authClient } from "@mobile/lib/auth-client";
import brand from "@tinkroo/brand";
import { router, useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import { Card, Typography, useThemeColor } from "heroui-native";
import { EmptyState } from "heroui-native-pro";
import { useEffect } from "react";
import { Linking, Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const fullWidth = Platform.OS === "ios" ? [frame({ maxWidth: Infinity })] : [];
const largeButton = Platform.OS === "ios" ? [controlSize("large")] : [];
/** Gives the small text buttons a 44pt tap target. */
const tapTarget =
  Platform.OS === "ios"
    ? [frame({ minHeight: 44 }), contentShape(shapes.rectangle())]
    : [];

export default function SharedScreen() {
  const { modelId } = useLocalSearchParams<{ modelId?: string }>();
  const insets = useSafeAreaInsets();
  const saved = useSaved();
  const { data } = authClient.useSession();
  // Logged in only when the session carries a user; the client can return
  // an object without one (e.g. when the API is unreachable).
  const session = data?.user ? data : null;
  const [accent, link, success] = useThemeColor(["accent", "link", "success"]);

  const model =
    (modelId ? saved.get(modelId) : undefined) ??
    (saved.isLoaded ? saved.models[0] : undefined);

  useEffect(() => {
    if (saved.isLoaded && !model) router.back();
  }, [saved.isLoaded, model]);

  if (!model) return <View className="flex-1 bg-background" />;

  return (
    <View
      className="gap-4 bg-background px-4 pt-4"
      style={{ paddingBottom: insets.bottom + 16 }}
    >
      <View className="flex-row justify-end">
        <Host matchContents seedColor={link}>
          <Button variant="text" onPress={() => router.back()}>
            <Text
              textStyle={{ color: link, fontWeight: "600" }}
              modifiers={tapTarget}
            >
              Done
            </Text>
          </Button>
        </Host>
      </View>

      <EmptyState>
        <EmptyState.Header>
          <EmptyState.Media variant="icon">
            <SymbolView
              name={{ ios: "checkmark.circle.fill", android: "check_circle" }}
              size={28}
              tintColor={success}
            />
          </EmptyState.Media>
          <EmptyState.Title accessibilityRole="header">
            {`Saved to ${brand.name}`}
          </EmptyState.Title>
          <EmptyState.Description>
            {session
              ? "It's in Saved. Add it to your cart when you're ready."
              : "Saved on this phone. Log in when you're ready to order."}
          </EmptyState.Description>
        </EmptyState.Header>
      </EmptyState>

      <Card>
        <Card.Body className="flex-row items-center gap-2">
          <ModelTile
            image={model.image}
            hex={model.hex}
            kind={model.url ? "link" : "file"}
          />
          <View className="flex-1 gap-1">
            <Typography weight="semibold">{model.name}</Typography>
            <Typography type="body-sm" color="muted">
              {model.size ? `${model.source} · ${model.size}` : model.source}
            </Typography>
          </View>
          {model.url ? (
            <Host
              matchContents
              seedColor={link}
              accessible
              accessibilityRole="link"
              accessibilityLabel={`Open ${model.name} on ${model.source}`}
            >
              <Button
                variant="text"
                onPress={() => model.url && Linking.openURL(model.url)}
              >
                <Text textStyle={{ color: link }} modifiers={tapTarget}>
                  Open link
                </Text>
              </Button>
            </Host>
          ) : null}
        </Card.Body>
      </Card>

      <Host
        matchContents={{ vertical: true }}
        seedColor={accent}
        style={{ width: "100%" }}
      >
        <Button
          variant="filled"
          onPress={() =>
            router.replace({
              pathname: "/add-to-cart/[modelId]",
              params: { modelId: model.id },
            })
          }
          modifiers={largeButton}
        >
          <Text style={{ width: "100%" }} modifiers={fullWidth}>
            Add to cart
          </Text>
        </Button>
      </Host>
    </View>
  );
}
