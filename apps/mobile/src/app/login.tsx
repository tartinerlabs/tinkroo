import { Button, Row, Text } from "@expo/ui";
import { Image as ComposeImage } from "@expo/ui/jetpack-compose";
import { Image as SwiftUIImage } from "@expo/ui/swift-ui";
import {
  controlSize,
  frame,
  resizable,
  tint,
} from "@expo/ui/swift-ui/modifiers";
import { Host } from "@mobile/components/host";
import { useGoogleLogin } from "@mobile/lib/login";
import brand from "@tinkroo/brand";
import { useAssets } from "expo-asset";
import { router, useLocalSearchParams, useNavigation } from "expo-router";
import { openBrowserAsync } from "expo-web-browser";
import { CloseButton, Typography, useThemeColor } from "heroui-native";
import { Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const GOOGLE_G = require("@mobile/assets/images/google-g.png");

/**
 * Google's full-colour G, which its branding rules require on the button.
 * SwiftUI's Image only reads files, so iOS loads the bundled PNG first.
 */
function GoogleG() {
  const [assets] = useAssets([GOOGLE_G]);

  if (Platform.OS !== "ios") {
    return <ComposeImage source={GOOGLE_G} tint={null} />;
  }
  const uri = assets?.[0]?.localUri;
  if (!uri) return null;
  return (
    <SwiftUIImage
      uiImage={uri}
      modifiers={[resizable(), frame({ width: 20, height: 20 })]}
    />
  );
}

const openWeb = (path: string) =>
  openBrowserAsync(`${process.env.EXPO_PUBLIC_API_URL}${path}`).catch(() => {});

export default function LoginScreen() {
  const { reason } = useLocalSearchParams<{ reason?: string }>();
  const isCart = reason === "cart";
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const accent = useThemeColor("accent");
  // Close only if this sheet is still showing: the screen that opened it may
  // already have moved on once the session appeared.
  const [isPending, login] = useGoogleLogin(() => {
    if (navigation.isFocused()) router.back();
  });

  return (
    <View
      className="gap-4 bg-background px-4 pt-4"
      style={{ paddingBottom: insets.bottom + 8 }}
    >
      <View className="flex-row items-start gap-2">
        <View className="flex-1 gap-1">
          <Typography.Heading type="h3" accessibilityRole="header">
            {isCart ? "Log in to send requests" : `Log in to ${brand.name}`}
          </Typography.Heading>
          <Typography type="body-sm" color="muted">
            {isCart
              ? "Your saved models and cart come with you. Makers see your first name only after they accept."
              : "Log in to order prints. Your saved models come with you."}
          </Typography>
        </View>
        <CloseButton accessibilityLabel="Close" onPress={() => router.back()} />
      </View>

      <Host
        matchContents={{ vertical: true }}
        seedColor={accent}
        style={{ width: "100%" }}
      >
        {/* Google's branding rules: the full-colour G on a light, dark or
            neutral button, never on a brand colour, so this is the system's
            bordered button tinted grey (Google's "neutral" style). */}
        <Button
          variant="outlined"
          disabled={isPending}
          onPress={login}
          modifiers={
            Platform.OS === "ios" ? [controlSize("large"), tint("primary")] : []
          }
        >
          <Row
            alignment="center"
            spacing={12}
            modifiers={
              Platform.OS === "ios" ? [frame({ maxWidth: Infinity })] : []
            }
          >
            <GoogleG />
            <Text>{isPending ? "Logging in…" : "Continue with Google"}</Text>
          </Row>
        </Button>
      </Host>

      <Typography color="muted" className="px-2 text-center text-sm">
        By continuing you agree to the{" "}
        <Typography
          className="text-sm text-link"
          accessibilityRole="link"
          onPress={() => openWeb("/terms")}
        >
          Terms
        </Typography>{" "}
        and{" "}
        <Typography
          className="text-sm text-link"
          accessibilityRole="link"
          onPress={() => openWeb("/privacy")}
        >
          Privacy Policy
        </Typography>
        .
      </Typography>
    </View>
  );
}
