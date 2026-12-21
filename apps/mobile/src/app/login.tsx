import { useGoogleLogin } from "@mobile/lib/login";
import brand from "@tinkroo/brand";
import { Image } from "expo-image";
import { router, useLocalSearchParams, useNavigation } from "expo-router";
import { openBrowserAsync } from "expo-web-browser";
import { Button, CloseButton, Typography } from "heroui-native";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const GOOGLE_G = require("@mobile/assets/images/google-g.png");

const openWeb = (path: string) =>
  openBrowserAsync(`${process.env.EXPO_PUBLIC_API_URL}${path}`).catch(() => {});

export default function LoginScreen() {
  const { reason } = useLocalSearchParams<{ reason?: string }>();
  const isCart = reason === "cart";
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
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

      {/* Google's standard light button, the same on iOS and Android: white
          fill, full-colour G, dark label and a grey outline. Its branding
          rules fix these colours, so they stay white in dark mode too. */}
      <Button
        variant="outline"
        size="lg"
        isDisabled={isPending}
        onPress={login}
        className="border-[#747775] bg-white"
      >
        <Image source={GOOGLE_G} style={{ width: 20, height: 20 }} />
        <Button.Label className="text-[#1F1F1F]">
          {isPending ? "Logging in…" : "Continue with Google"}
        </Button.Label>
      </Button>

      <Typography color="muted" className="px-2 text-center text-sm">
        By continuing you agree to the{" "}
        <Typography
          className="text-sm text-link underline"
          accessibilityRole="link"
          onPress={() => openWeb("/terms")}
        >
          Terms
        </Typography>{" "}
        and{" "}
        <Typography
          className="text-sm text-link underline"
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
