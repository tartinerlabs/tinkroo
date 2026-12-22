import { setMode } from "@mobile/lib/mode";
import { useToast } from "@mobile/lib/use-toast";
import brand from "@tinkroo/brand";
import Constants from "expo-constants";
import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import { openBrowserAsync } from "expo-web-browser";
import {
  Accordion,
  ListGroup,
  Separator,
  Typography,
  useThemeColor,
} from "heroui-native";
import { Fragment } from "react";
import { Linking, ScrollView, View } from "react-native";

const SUPPORT_EMAIL = "help@tinkroo.com";

// The same guides as the website's Help page.
const guides = [
  {
    id: "how",
    title: `How ${brand.name} works`,
    body: "Save models you like, add them to your cart and send a request to up to 3 Makers near you. The first to accept gives you one price and a ready-by date. You pay, they print, and you collect from them.",
  },
  {
    id: "pickup",
    title: "Pickup and codes",
    body: "Your Maker’s postal code shows on your order page when it’s ready to collect. Agree a time in chat, then show your 4-digit collection code when you meet.",
  },
  {
    id: "paying",
    title: "Paying and refunds",
    body: "You pay the Maker’s price plus a S$ 0.50 service fee. If the Maker can’t finish your order after you’ve paid, you get a full refund and can choose another Maker. If something’s wrong with a print, report it from your order page.",
  },
  {
    id: "safety",
    title: "Safety and privacy",
    body: "Makers see your name only after they accept, and only the Maker who accepts can download your files. Chats and photos disappear 7 days after you collect. You can block someone from their chat.",
  },
];

const legalPages = [
  { title: "Terms", path: "/terms" },
  { title: "Privacy", path: "/privacy" },
];

/** Help and legal: short guides, ways to reach us, then the legal pages. */
export default function HelpScreen() {
  const [muted, linkColor] = useThemeColor(["muted", "link"]);
  const { toast } = useToast();
  const version = Constants.expoConfig?.version ?? "";
  const build = Constants.expoConfig?.ios?.buildNumber;

  const email = () =>
    Linking.openURL(`mailto:${SUPPORT_EMAIL}`).catch(() =>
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
          Guides
        </Typography>
        <Accordion selectionMode="single" variant="surface">
          {guides.map((guide) => (
            <Accordion.Item key={guide.id} value={guide.id}>
              <Accordion.Trigger>
                <Typography weight="medium" className="flex-1">
                  {guide.title}
                </Typography>
                <Accordion.Indicator />
              </Accordion.Trigger>
              <Accordion.Content>
                <Typography color="muted">{guide.body}</Typography>
              </Accordion.Content>
            </Accordion.Item>
          ))}
        </Accordion>
      </View>

      <ListGroup>
        <ListGroup.Item
          accessibilityRole="button"
          onPress={() => router.push("/how-to-share")}
        >
          <ListGroup.ItemContent>
            <ListGroup.ItemTitle>How to add models</ListGroup.ItemTitle>
          </ListGroup.ItemContent>
          <ListGroup.ItemSuffix />
        </ListGroup.Item>
      </ListGroup>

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
            accessibilityLabel="Problem with an order. Pick the order to report it."
            onPress={reportFromOrder}
          >
            <ListGroup.ItemPrefix>
              <SymbolView
                name={{ ios: "exclamationmark.bubble", android: "report" }}
                size={20}
                tintColor={muted}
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
            onPress={email}
          >
            <ListGroup.ItemPrefix>
              <SymbolView
                name={{ ios: "envelope", android: "mail" }}
                size={20}
                tintColor={muted}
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
                tintColor={linkColor}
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
