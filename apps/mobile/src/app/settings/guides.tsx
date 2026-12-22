import brand from "@tinkroo/brand";
import { router } from "expo-router";
import { Accordion, ListGroup, Typography } from "heroui-native";
import { ScrollView, View } from "react-native";

// The same guides as the website's Guides page.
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

/** Short answers, and how to add models. */
export default function GuidesScreen() {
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
          Ordering on Tinkroo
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
    </ScrollView>
  );
}
