import * as DocumentPicker from "expo-document-picker";
import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import { ListGroup, Separator, useThemeColor, useToast } from "heroui-native";
import { type ComponentProps, Fragment } from "react";

/** Model files a maker can slice. */
const MODEL_FILE = /\.(stl|3mf|obj)$/i;

type Icon = ComponentProps<typeof SymbolView>["name"];

export type Way = {
  icon: Icon;
  title: string;
  description: string;
  onPress: () => void;
};

export function useWays(): Way[] {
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
    router.push({
      pathname: "/upload-model",
      params: {
        file: file.name,
        bytes: String(file.size ?? 0),
        uri: file.uri,
      },
    });
  };

  return [
    {
      icon: { ios: "link", android: "link" },
      title: "Paste a link",
      description: "From a model website",
      onPress: () => router.push("/paste-link"),
    },
    {
      icon: { ios: "doc.badge.plus", android: "upload_file" },
      title: "Upload a file",
      description: "A model file from your phone",
      onPress: () =>
        pickFile().catch(() =>
          toast.show({ label: "Couldn’t open Files. Try again." }),
        ),
    },
    {
      icon: { ios: "sparkles", android: "lightbulb" },
      title: "Browse ideas",
      description: "Things Makers like to print",
      onPress: () => router.push("/browse"),
    },
  ];
}

/** The three ways to add a model, as a list with descriptions. */
export function WayList({ ways }: { ways: Way[] }) {
  const foreground = useThemeColor("foreground");
  return (
    <ListGroup accessibilityLabel="Ways to add a model">
      {ways.map((way, index) => (
        <Fragment key={way.title}>
          {index > 0 ? <Separator className="mx-4" /> : null}
          <ListGroup.Item
            accessibilityRole="button"
            accessibilityLabel={`${way.title}. ${way.description}.`}
            onPress={way.onPress}
          >
            <ListGroup.ItemPrefix>
              <SymbolView
                name={way.icon}
                size={22}
                tintColor={foreground}
                accessible={false}
              />
            </ListGroup.ItemPrefix>
            <ListGroup.ItemContent className="gap-1">
              <ListGroup.ItemTitle>{way.title}</ListGroup.ItemTitle>
              <ListGroup.ItemDescription>
                {way.description}
              </ListGroup.ItemDescription>
            </ListGroup.ItemContent>
            <ListGroup.ItemSuffix />
          </ListGroup.Item>
        </Fragment>
      ))}
    </ListGroup>
  );
}
