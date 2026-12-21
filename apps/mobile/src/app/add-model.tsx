import { Button, Text } from "@expo/ui";
import { Host } from "@mobile/components/host";
import { useToast } from "@mobile/lib/use-toast";
import brand from "@tinkroo/brand";
import * as DocumentPicker from "expo-document-picker";
import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import {
  CloseButton,
  ListGroup,
  Separator,
  Typography,
  useThemeColor,
} from "heroui-native";
import type { ComponentProps } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** Model files a maker can slice. */
const MODEL_FILE = /\.(stl|3mf|obj)$/i;

function Option({
  icon,
  title,
  description,
  onPress,
}: {
  icon: ComponentProps<typeof SymbolView>["name"];
  title: string;
  description: string;
  onPress: () => void;
}) {
  const foreground = useThemeColor("foreground");
  return (
    <ListGroup.Item
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${description}.`}
      onPress={onPress}
    >
      <ListGroup.ItemPrefix>
        <SymbolView
          name={icon}
          size={22}
          tintColor={foreground}
          accessible={false}
        />
      </ListGroup.ItemPrefix>
      <ListGroup.ItemContent className="gap-1">
        <ListGroup.ItemTitle>{title}</ListGroup.ItemTitle>
        <ListGroup.ItemDescription>{description}</ListGroup.ItemDescription>
      </ListGroup.ItemContent>
      <ListGroup.ItemSuffix />
    </ListGroup.Item>
  );
}

/** The three ways in: paste a link, upload a file, browse ideas. */
export default function AddModelScreen() {
  const insets = useSafeAreaInsets();
  const link = useThemeColor("link");
  const { toast } = useToast();

  const pickFile = async () => {
    const result = await DocumentPicker.getDocumentAsync({
      type: "*/*",
      copyToCacheDirectory: true,
    });
    const file = result.canceled ? undefined : result.assets[0];
    if (!file) return;
    if (!MODEL_FILE.test(file.name)) {
      toast.show({ label: "Pick an STL, 3MF or OBJ file." });
      return;
    }
    router.replace({
      pathname: "/upload-model",
      params: {
        file: file.name,
        bytes: String(file.size ?? 0),
        uri: file.uri,
      },
    });
  };

  return (
    <View
      className="gap-4 bg-background px-4 pt-6"
      style={{ paddingBottom: insets.bottom + 16 }}
    >
      <View className="flex-row items-center justify-between gap-2">
        <Typography.Heading type="h3" accessibilityRole="header">
          Add a model
        </Typography.Heading>
        <CloseButton accessibilityLabel="Close" onPress={() => router.back()} />
      </View>

      <ListGroup accessibilityLabel="Ways to add a model">
        <Option
          icon={{ ios: "link", android: "link" }}
          title="Paste a link"
          description="From Printables, MakerWorld or Thingiverse"
          onPress={() => router.replace("/paste-link")}
        />
        <Separator className="mx-4" />
        <Option
          icon={{ ios: "doc.badge.plus", android: "upload_file" }}
          title="Upload a file"
          description="STL, 3MF or OBJ from Files"
          onPress={() =>
            pickFile().catch(() =>
              toast.show({ label: "Couldn’t open Files. Try again." }),
            )
          }
        />
        <Separator className="mx-4" />
        <Option
          icon={{ ios: "sparkles", android: "lightbulb" }}
          title="Browse ideas"
          description="Models Makers recommend printing"
          onPress={() => router.replace("/browse")}
        />
      </ListGroup>

      <View className="items-start gap-1 px-1">
        <Typography type="body-sm" color="muted">
          Tip: on a model&apos;s page, tap Share and pick {brand.name}.
        </Typography>
        <Host matchContents seedColor={link}>
          <Button
            variant="text"
            onPress={() => router.replace("/how-to-share")}
          >
            <Text textStyle={{ color: link }}>How to share a model</Text>
          </Button>
        </Host>
      </View>
    </View>
  );
}
