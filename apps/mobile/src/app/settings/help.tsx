import { setMode } from "@mobile/lib/mode";
import { useToast } from "@mobile/lib/use-toast";
import brand from "@tinkroo/brand";
import Constants from "expo-constants";
import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import { openBrowserAsync } from "expo-web-browser";
import { ListGroup, Separator, Typography, useThemeColor } from "heroui-native";
import { Fragment } from "react";
import { Linking, ScrollView, View } from "react-native";

const SUPPORT_EMAIL = "contact@tinkroo.com";

const legalPages = [
  { title: "Terms", path: "/terms" },
  { title: "Privacy", path: "/privacy" },
];

/** Help and legal: ways to get help, then the legal pages. */
export default function HelpScreen() {
  const [muted, foreground] = useThemeColor(["muted", "foreground"]);
  const { toast } = useToast();
  const version = Constants.expoConfig?.version ?? "";
  const build = Constants.expoConfig?.ios?.buildNumber;

  const email = (query = "") =>
    Linking.openURL(`mailto:${SUPPORT_EMAIL}${query}`).catch(() =>
      toast.show({ label: `Email us at ${SUPPORT_EMAIL}` }),
    );
  // A problem is reported from its order, so pick the order first.
  const reportFromOrder = () => {
    // Maker mode has no Orders tab.
    setMode("shopping");
    router.dismissTo("/orders");
  };

  const openWeb = (path: string) =>
    openBrowserAsync(`${process.env.EXPO_PUBLIC_API_URL}${path}`).catch(() =>
      toast.show({ label: "Couldn't open the page" }),
    );

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      className="bg-background"
      contentContainerClassName="w-full max-w-2xl self-center p-4 gap-6"
    >
      <View className="gap-1">
        <Typography
          type="body-xs"
          color="muted"
          accessibilityRole="header"
          className="px-4"
        >
          Get help
        </Typography>
        <ListGroup>
          <ListGroup.Item
            accessibilityRole="button"
            onPress={() => router.push("/settings/guides")}
          >
            <ListGroup.ItemPrefix>
              <SymbolView
                name={{ ios: "book", android: "menu_book" }}
                size={20}
                tintColor={foreground}
              />
            </ListGroup.ItemPrefix>
            <ListGroup.ItemContent>
              <ListGroup.ItemTitle>Guides</ListGroup.ItemTitle>
              <ListGroup.ItemDescription>
                Finding models, ordering, collecting
              </ListGroup.ItemDescription>
            </ListGroup.ItemContent>
            <ListGroup.ItemSuffix />
          </ListGroup.Item>
          <Separator className="mx-4" />
          <ListGroup.Item
            accessibilityRole="button"
            accessibilityLabel="Problem with an order. Pick the order to report it."
            onPress={reportFromOrder}
          >
            <ListGroup.ItemPrefix>
              <SymbolView
                name={{ ios: "exclamationmark.bubble", android: "report" }}
                size={20}
                tintColor={foreground}
              />
            </ListGroup.ItemPrefix>
            <ListGroup.ItemContent>
              <ListGroup.ItemTitle>Problem with an order</ListGroup.ItemTitle>
              <ListGroup.ItemDescription>
                Pick the order to report it
              </ListGroup.ItemDescription>
            </ListGroup.ItemContent>
            <ListGroup.ItemSuffix />
          </ListGroup.Item>
          <Separator className="mx-4" />
          <ListGroup.Item
            accessibilityRole="link"
            accessibilityLabel={`Email us at ${SUPPORT_EMAIL}. We reply within 1 working day.`}
            onPress={() => email()}
          >
            <ListGroup.ItemPrefix>
              <SymbolView
                name={{ ios: "envelope", android: "mail" }}
                size={20}
                tintColor={foreground}
              />
            </ListGroup.ItemPrefix>
            <ListGroup.ItemContent>
              <ListGroup.ItemTitle>Email us</ListGroup.ItemTitle>
              <ListGroup.ItemDescription>
                {`${SUPPORT_EMAIL}. We reply within 1 working day.`}
              </ListGroup.ItemDescription>
            </ListGroup.ItemContent>
            <ListGroup.ItemSuffix>
              <SymbolView
                name={{ ios: "arrow.up.right", android: "open_in_new" }}
                size={14}
                tintColor={muted}
              />
            </ListGroup.ItemSuffix>
          </ListGroup.Item>
          <Separator className="mx-4" />
          <ListGroup.Item
            accessibilityRole="link"
            accessibilityLabel="Suggest something. Tell us what's missing."
            onPress={() => email("?subject=Suggestion")}
          >
            <ListGroup.ItemPrefix>
              <SymbolView
                name={{ ios: "lightbulb", android: "lightbulb" }}
                size={20}
                tintColor={foreground}
              />
            </ListGroup.ItemPrefix>
            <ListGroup.ItemContent>
              <ListGroup.ItemTitle>Suggest something</ListGroup.ItemTitle>
              <ListGroup.ItemDescription>
                Tell us what's missing
              </ListGroup.ItemDescription>
            </ListGroup.ItemContent>
            <ListGroup.ItemSuffix>
              <SymbolView
                name={{ ios: "arrow.up.right", android: "open_in_new" }}
                size={14}
                tintColor={muted}
              />
            </ListGroup.ItemSuffix>
          </ListGroup.Item>
        </ListGroup>
      </View>

      <View className="gap-1">
        <Typography
          type="body-xs"
          color="muted"
          accessibilityRole="header"
          className="px-4"
        >
          Legal
        </Typography>
        <ListGroup>
          {legalPages.map(({ title, path }, index) => (
            <Fragment key={path}>
              {index > 0 ? <Separator className="mx-4" /> : null}
              <ListGroup.Item
                accessibilityRole="link"
                onPress={() => openWeb(path)}
              >
                <ListGroup.ItemContent>
                  <ListGroup.ItemTitle>{title}</ListGroup.ItemTitle>
                </ListGroup.ItemContent>
                <ListGroup.ItemSuffix />
              </ListGroup.Item>
            </Fragment>
          ))}
        </ListGroup>
      </View>

      <Typography type="body-xs" color="muted" className="px-4">
        {brand.name} {version}
        {build ? ` (${build})` : ""}
      </Typography>
    </ScrollView>
  );
}
