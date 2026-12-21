import { Button, Text } from "@expo/ui";
import { controlSize, frame } from "@expo/ui/swift-ui/modifiers";
import {
  AccountToolbar,
  useMakerMode,
} from "@mobile/components/account-button";
import { Host } from "@mobile/components/host";
import { ModelTile } from "@mobile/components/model-tile";
import { ideas, models, statusLabel } from "@mobile/data/mock";
import { useOrders, useSaved } from "@mobile/data/store";
import type { Order } from "@mobile/data/types";
import { switchMode } from "@mobile/lib/mode";
import { useTRPC } from "@mobile/lib/trpc";
import { useQuery } from "@tanstack/react-query";
import * as DocumentPicker from "expo-document-picker";
import { type Href, Link, router } from "expo-router";
import { SymbolView } from "expo-symbols";
import {
  Card,
  ListGroup,
  PressableFeedback,
  Separator,
  Typography,
  useThemeColor,
  useToast,
} from "heroui-native";
import { type ComponentProps, Fragment } from "react";
import { Platform, ScrollView, useWindowDimensions, View } from "react-native";

const fullWidth = Platform.OS === "ios" ? [frame({ maxWidth: Infinity })] : [];
const largeButton = Platform.OS === "ios" ? [controlSize("large")] : [];

/** Model files a maker can slice. */
const MODEL_FILE = /\.(stl|3mf|obj)$/i;

type Icon = ComponentProps<typeof SymbolView>["name"];

/** Something waiting on this customer: pay, collect, or choose again. */
type NeedsYouItem = {
  key: string;
  status: string;
  /** Text colour class for the status line. */
  tone: "text-success" | "text-warning" | "text-muted";
  title: string;
  details: string[];
  image?: string;
  hex: string;
  kind: "link" | "file";
  action: string;
  href: Href;
};

const orderItem = (order: Order): NeedsYouItem => {
  const lead = order.lines[0];
  const base = {
    key: `order-${order.id}`,
    title: order.title,
    image: lead?.image,
    hex: lead?.hex ?? "#e7e5e4",
    kind: "link" as const,
    href: {
      pathname: "/orders/[orderId]",
      params: { orderId: order.id },
    } as Href,
  };
  if (order.awaitingPayment) {
    return {
      ...base,
      status: `${order.owner?.name ?? "Your Maker"} accepted`,
      tone: "text-success",
      details: [
        [order.total, order.payBy ? `pay by ${order.payBy}` : null]
          .filter(Boolean)
          .join(" · "),
      ],
      action: order.total ? `Pay ${order.total}` : "Pay",
      href: { pathname: "/pay/[orderId]", params: { orderId: order.id } },
    };
  }
  if (order.status === "ready") {
    return {
      ...base,
      status: statusLabel.ready,
      tone: "text-success",
      details: order.pickup?.window ? [order.pickup.window] : [],
      action: "See pickup details",
    };
  }
  // Expired or released: the customer chooses makers again.
  return {
    ...base,
    status: statusLabel[order.status],
    tone: "text-warning",
    details: [order.summary],
    action: "Choose makers again",
  };
};

const ordersNeedingYou = (orders: Order[]) => [
  ...orders.filter((o) => o.awaitingPayment),
  ...orders.filter((o) => !o.awaitingPayment && o.status === "ready"),
  ...orders.filter((o) => o.status === "expired" || o.status === "released"),
];

/** The most urgent item, with the screen's one filled button. */
function LeadCard({ item }: { item: NeedsYouItem }) {
  const accent = useThemeColor("accent");
  return (
    <Card>
      <Card.Body className="gap-4">
        <View
          accessible
          accessibilityLabel={[item.status, item.title, ...item.details].join(
            ", ",
          )}
          className="flex-row items-center gap-4"
        >
          <ModelTile
            image={item.image}
            hex={item.hex}
            kind={item.kind}
            size={64}
          />
          <View className="flex-1 gap-0.5">
            <Typography type="body-sm" weight="semibold" className={item.tone}>
              {item.status}
            </Typography>
            <Typography weight="semibold">{item.title}</Typography>
            {item.details.map((line) => (
              <Typography key={line} type="body-sm" color="muted">
                {line}
              </Typography>
            ))}
          </View>
        </View>
        <Host
          matchContents={{ vertical: true }}
          seedColor={accent}
          style={{ width: "100%" }}
        >
          <Button
            variant="filled"
            onPress={() => router.push(item.href)}
            modifiers={largeButton}
          >
            <Text style={{ width: "100%" }} modifiers={fullWidth}>
              {item.action}
            </Text>
          </Button>
        </Host>
      </Card.Body>
    </Card>
  );
}

/** The rest of Needs you: quieter rows that open the order or request. */
function NeedsYouRows({ items }: { items: NeedsYouItem[] }) {
  return (
    <ListGroup accessibilityLabel="More that needs you">
      {items.map((item, index) => (
        <Fragment key={item.key}>
          {index > 0 ? <Separator className="mx-4" /> : null}
          <ListGroup.Item
            accessibilityRole="button"
            accessibilityLabel={`${item.status}, ${item.title}`}
            onPress={() => router.push(item.href)}
          >
            <ListGroup.ItemPrefix>
              <ModelTile
                image={item.image}
                hex={item.hex}
                kind={item.kind}
                size={48}
              />
            </ListGroup.ItemPrefix>
            <ListGroup.ItemContent className="gap-0.5">
              <Typography
                type="body-sm"
                weight="semibold"
                className={item.tone}
              >
                {item.status}
              </Typography>
              <ListGroup.ItemTitle>{item.title}</ListGroup.ItemTitle>
            </ListGroup.ItemContent>
            <ListGroup.ItemSuffix />
          </ListGroup.Item>
        </Fragment>
      ))}
    </ListGroup>
  );
}

type Way = {
  icon: Icon;
  title: string;
  description: string;
  onPress: () => void;
};

function useWays(): Way[] {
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

/** Three tiles in a row, for people who have used the app before. */
function WayTiles({ ways }: { ways: Way[] }) {
  const foreground = useThemeColor("foreground");
  return (
    <View className="flex-row gap-2">
      {ways.map((way) => (
        <PressableFeedback
          key={way.title}
          accessibilityRole="button"
          accessibilityLabel={`${way.title}. ${way.description}.`}
          onPress={way.onPress}
          className="h-22 flex-1 items-center justify-center gap-2 rounded-2xl bg-default"
        >
          <SymbolView
            name={way.icon}
            size={24}
            tintColor={foreground}
            accessible={false}
          />
          <Typography type="body-sm" weight="semibold">
            {way.title}
          </Typography>
        </PressableFeedback>
      ))}
    </View>
  );
}

/** The same three ways as a list with descriptions, for a first launch. */
function WayList({ ways }: { ways: Way[] }) {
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

function SectionHeader({
  title,
  more,
}: {
  title: string;
  more?: { label: string; href: Href; accessibilityLabel?: string };
}) {
  return (
    <View className="flex-row items-baseline justify-between px-1">
      <Typography type="h4" weight="bold" accessibilityRole="header">
        {title}
      </Typography>
      {more ? (
        <Link href={more.href} asChild>
          <PressableFeedback
            accessibilityRole="link"
            accessibilityLabel={more.accessibilityLabel ?? more.label}
            // The short label gets a 44pt tap target.
            hitSlop={12}
          >
            <Typography type="body-sm" weight="semibold" className="text-link">
              {more.label}
            </Typography>
          </PressableFeedback>
        </Link>
      ) : null}
    </View>
  );
}

export default function HomeScreen() {
  const trpc = useTRPC();
  const saved = useSaved();
  const { orders } = useOrders();
  const ways = useWays();
  const { toast } = useToast();
  const { width } = useWindowDimensions();
  const ink = useThemeColor("foreground");

  // A Maker's waiting requests stay in Maker mode; here one row says how
  // many are waiting and switches over.
  const { isMaker } = useMakerMode();
  const { data: counts } = useQuery({
    ...trpc.maker.counts.queryOptions(),
    enabled: isMaker,
  });
  const waiting = isMaker ? (counts?.requests ?? 0) : 0;
  const needsYou = ordersNeedingYou(orders ?? []).map(orderItem);
  const [lead, ...rest] = needsYou;

  const firstLaunch =
    saved.isLoaded && saved.models.length === 0 && needsYou.length === 0;

  // Two ideas per row on phones, more on wider windows.
  const columns = width >= 1024 ? 4 : width >= 700 ? 3 : 2;
  const starterIdeas = ideas
    .flatMap((idea) => {
      const model = models.find((m) => m.id === idea.modelId);
      return model ? [{ ...idea, model }] : [];
    })
    .slice(0, columns * 2);

  const saveIdea = (model: (typeof models)[number]) => {
    if (saved.has(model.id)) {
      toast.show({ label: `${model.name} is already in Saved` });
      return;
    }
    saved.add({ ...model, isNew: true });
    toast.show({ label: `Saved ${model.name}` });
  };

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      className="bg-background"
      contentContainerClassName="w-full max-w-5xl self-center p-4 gap-6"
    >
      <AccountToolbar />

      {waiting > 0 ? (
        <ListGroup accessibilityLabel="Maker mode">
          <ListGroup.Item
            accessibilityRole="button"
            accessibilityHint="Switches to Maker mode"
            onPress={() => switchMode("maker")}
          >
            <ListGroup.ItemPrefix>
              <SymbolView
                name={{ ios: "printer", android: "print" }}
                size={22}
                tintColor={ink}
              />
            </ListGroup.ItemPrefix>
            <ListGroup.ItemContent>
              <ListGroup.ItemTitle>
                {`${waiting} print ${waiting === 1 ? "request" : "requests"} waiting`}
              </ListGroup.ItemTitle>
              <ListGroup.ItemDescription>
                Switch to Maker to reply
              </ListGroup.ItemDescription>
            </ListGroup.ItemContent>
            <ListGroup.ItemSuffix />
          </ListGroup.Item>
        </ListGroup>
      ) : null}

      {firstLaunch ? (
        <>
          <View className="gap-2 px-1">
            <Typography type="h3" weight="bold" accessibilityRole="header">
              Get it 3D printed by a Maker near you
            </Typography>
            <Typography color="muted">
              Add a model you like, choose a Maker nearby, and collect it.
            </Typography>
          </View>

          <WayList ways={ways} />

          <View className="gap-2">
            <SectionHeader
              title="Ideas to start with"
              more={{ label: "Browse all", href: "/browse" }}
            />
            <View className="flex-row flex-wrap gap-x-2 gap-y-6">
              {starterIdeas.map(({ model, category }) => (
                <PressableFeedback
                  key={model.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${model.name}. ${category}.`}
                  accessibilityHint="Adds it to Saved"
                  onPress={() => saveIdea(model)}
                  className="gap-2 rounded-2xl"
                  style={{
                    width:
                      (Math.min(width, 1024) - 32 - (columns - 1) * 8) /
                      columns,
                  }}
                >
                  <ModelTile image={model.image} hex={model.hex} size="fill" />
                  <View className="gap-0.5 px-0.5">
                    <Typography type="body-sm" weight="semibold">
                      {model.name}
                    </Typography>
                    <Typography type="body-xs" color="muted">
                      {category}
                    </Typography>
                  </View>
                </PressableFeedback>
              ))}
            </View>
          </View>
        </>
      ) : (
        <>
          {lead ? (
            <View className="gap-2">
              <SectionHeader title="Needs you" />
              <LeadCard item={lead} />
              {rest.length > 0 ? <NeedsYouRows items={rest} /> : null}
            </View>
          ) : null}

          <View className="gap-2">
            <SectionHeader title="Print something" />
            <WayTiles ways={ways} />
          </View>

          {saved.models.length > 0 ? (
            <View className="gap-2">
              <SectionHeader
                title="Saved"
                more={{
                  label: `See all ${saved.models.length}`,
                  href: "/home/saved",
                  accessibilityLabel: `See all ${saved.models.length} saved models`,
                }}
              />
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                className="-mx-4"
                contentContainerClassName="gap-2 px-4"
              >
                {saved.models.map((model) => (
                  <Link
                    key={model.id}
                    href={{
                      pathname: "/model/[modelId]",
                      params: { modelId: model.id },
                    }}
                    asChild
                  >
                    <PressableFeedback
                      accessibilityRole="button"
                      accessibilityLabel={model.name}
                      accessibilityHint="Shows the model's details"
                      className="w-26 gap-2 rounded-2xl"
                    >
                      <ModelTile
                        image={model.image}
                        hex={model.hex}
                        size="fill"
                        kind={model.url ? "link" : "file"}
                      />
                      <Typography
                        type="body-sm"
                        weight="semibold"
                        numberOfLines={2}
                        className="px-0.5"
                      >
                        {model.name}
                      </Typography>
                    </PressableFeedback>
                  </Link>
                ))}
              </ScrollView>
            </View>
          ) : null}
        </>
      )}
    </ScrollView>
  );
}
