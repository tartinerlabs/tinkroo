import { Button, Text } from "@expo/ui";
import { controlSize, frame } from "@expo/ui/swift-ui/modifiers";
import { Host } from "@mobile/components/host";
import brand from "@tinkroo/brand";
import { router } from "expo-router";
import { Typography, useThemeColor } from "heroui-native";
import { Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const steps = [
  "Open a model on Printables, MakerWorld or Thingiverse.",
  "Tap Share.",
  // iOS hides new share extensions until they are turned on under More.
  Platform.OS === "ios"
    ? `Choose ${brand.name}. Not there? Tap More and turn it on.`
    : `Choose ${brand.name}.`,
];

export default function HowToShareScreen() {
  const insets = useSafeAreaInsets();
  const accent = useThemeColor("accent");

  return (
    <View
      className="gap-6 bg-background px-4 pt-8"
      style={{ paddingBottom: insets.bottom + 16 }}
    >
      <Typography.Heading type="h3" accessibilityRole="header">
        How to add models
      </Typography.Heading>

      <View className="gap-2">
        {steps.map((step, index) => (
          <Typography key={step}>{`${index + 1}. ${step}`}</Typography>
        ))}
      </View>

      <Typography type="body-sm" color="muted">
        Sites that work: Printables, MakerWorld and Thingiverse. For other
        sites, download the file and use Upload a file.
      </Typography>

      <Host
        matchContents={{ vertical: true }}
        seedColor={accent}
        style={{ width: "100%" }}
      >
        <Button
          variant="filled"
          onPress={() => router.back()}
          modifiers={Platform.OS === "ios" ? [controlSize("large")] : []}
        >
          <Text
            style={{ width: "100%" }}
            modifiers={
              Platform.OS === "ios" ? [frame({ maxWidth: Infinity })] : []
            }
          >
            Done
          </Text>
        </Button>
      </Host>
    </View>
  );
}
