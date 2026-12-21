import { useToast } from "@mobile/lib/use-toast";
import brand from "@tinkroo/brand";
import Constants from "expo-constants";
import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import {
  Accordion,
  ListGroup,
  Separator,
  Typography,
  useThemeColor,
} from "heroui-native";
import { Linking, ScrollView, View } from "react-native";

const SUPPORT_EMAIL = "help@tinkroo.com";

// Sample copy, matching the sample numbers on the marketing pages.
const guides = [
  {
    id: "how",
    title: `How ${brand.name} works`,
    body: "Save models you like, add them to your cart and send a request to up to 3 Makers near you. The first to accept gives you one price and a ready-by date. You pay, they print, and you collect from them.",
  },
  {
    id: "pickup",
    title: "Pickup and codes",
    body: "Your Maker’s postal code shows once you’ve paid. When your order is ready, pick a time with them and show your 4-digit pickup code at the door.",
  },
  {
    id: "paying",
    title: "Paying and refunds",
    body: "You pay the Maker’s price plus a S$ 0.50 service fee. The Maker is paid 2 working days after you collect. If a print fails or isn’t what you asked for, they reprint it free; if they can’t, or they miss your pickup, you get a full refund.",
  },
  {
    id: "safety",
    title: "Safety and privacy",
    body: "Makers see your first name only after they accept, and your files stay private until then. Chats and photos are deleted 7 days after you collect.",
  },
];

/** Help: short guides, then ways to reach us. */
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
    router.dismissAll();
    router.navigate("/orders");
  };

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

      <View className="gap-1">
        <Typography
          type="body-xs"
          color="muted"
          accessibilityRole="header"
          className="px-4"
        >
          Contact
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
                We reply within 1 working day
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

      <Typography type="body-xs" color="muted" className="px-4">
        {brand.name} {version}
        {build ? ` (${build})` : ""}
      </Typography>
    </ScrollView>
  );
}
