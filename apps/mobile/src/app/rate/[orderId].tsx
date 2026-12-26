import { Button, Text } from "@expo/ui";
import {
  contentShape,
  controlSize,
  frame,
  shapes,
} from "@expo/ui/swift-ui/modifiers";
import { Host } from "@mobile/components/host";
import { ModelTile } from "@mobile/components/model-tile";
import { firstName } from "@mobile/data/orders";
import { useOrders } from "@mobile/data/orders-store";
import type { RatingTag } from "@mobile/data/types";
import { useToast } from "@mobile/lib/use-toast";
import { isTRPCClientError } from "@trpc/client";
import { RATING_TAG_LABELS } from "@web/lib/format";
import { router, useLocalSearchParams } from "expo-router";
import {
  Label,
  TagGroup,
  TextArea,
  TextField,
  Typography,
  useThemeColor,
} from "heroui-native";
import { Rating } from "heroui-native-pro";
import { useState, useTransition } from "react";
import { Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const COMMENT_MAX = 500;

const large = Platform.OS === "ios" ? [controlSize("large")] : [];
const fullWidth = Platform.OS === "ios" ? [frame({ maxWidth: Infinity })] : [];

/** Rates the maker of a collected order: stars, quick tags and a comment. */
export default function RateScreen() {
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const { orders, rate } = useOrders();
  const insets = useSafeAreaInsets();
  const { toast } = useToast();
  const [accent, link] = useThemeColor(["accent", "link"]);
  const [stars, setStars] = useState(0);
  const [tags, setTags] = useState<Set<RatingTag>>(new Set());
  const [comment, setComment] = useState("");
  const [isPending, startTransition] = useTransition();
  // Keeps the form up while the sheet closes, after the order shows as rated
  const [sent, setSent] = useState(false);
  const order = orders.find((o) => o.id === orderId);
  const ownerFirstName = order?.owner ? firstName(order.owner.name) : "";
  const canRate = sent || (order?.status === "collected" && !order.rating);

  const send = () =>
    startTransition(async () => {
      if (!order || stars === 0) return;
      try {
        setSent(true);
        await rate(order.id, {
          stars,
          tags: [...tags],
          comment: comment.trim() || undefined,
        });
        router.back();
        toast.show({ label: `Thanks for rating ${ownerFirstName}` });
      } catch (error) {
        setSent(false);
        // The store throws the server's own message as a plain error; a tRPC
        // error is a failed connection or a technical one.
        toast.show({
          label:
            error instanceof Error && !isTRPCClientError(error)
              ? error.message
              : "Couldn’t send your rating. Try again.",
        });
      }
    });

  const notNow = (
    <View className="items-end">
      <Host matchContents seedColor={link}>
        <Button variant="text" onPress={() => router.back()}>
          <Text
            textStyle={{ color: link, fontWeight: "600" }}
            modifiers={
              Platform.OS === "ios"
                ? [
                    frame({ minHeight: 44, minWidth: 88 }),
                    contentShape(shapes.rectangle()),
                  ]
                : []
            }
          >
            {canRate ? "Not now" : "Close"}
          </Text>
        </Button>
      </Host>
    </View>
  );

  if (!order || !canRate) {
    return (
      <View
        className="gap-4 bg-background px-4 pt-4"
        style={{ paddingBottom: insets.bottom + 8 }}
      >
        {notNow}
        <View className="gap-2 px-2">
          <Typography.Heading type="h3" accessibilityRole="header">
            {order?.rating ? "Already rated" : "Can’t rate this order"}
          </Typography.Heading>
          <Typography color="muted">
            {order?.rating
              ? `You rated ${ownerFirstName} ${order.rating.stars} out of 5. Thank you.`
              : "You can rate your Maker once you’ve collected your prints."}
          </Typography>
        </View>
      </View>
    );
  }

  const lead =
    order.lines.find((line) => order.title.startsWith(line.name)) ??
    order.lines[0];

  return (
    <View
      className="gap-6 bg-background px-4 pt-4"
      style={{ paddingBottom: insets.bottom + 8 }}
    >
      {notNow}

      <View className="flex-row items-center gap-2 px-2">
        {lead ? (
          <ModelTile image={lead.image} hex={lead.hex} size={72} />
        ) : null}
        <View className="min-w-0 flex-1 gap-1">
          <Typography type="body-sm" color="muted">
            Collected from {ownerFirstName}
          </Typography>
          <Typography weight="semibold">{order.title}</Typography>
        </View>
      </View>

      <View className="gap-4 px-2">
        <Typography.Heading type="h3" accessibilityRole="header">
          How did it go?
        </Typography.Heading>
        <Rating
          value={stars}
          onValueChange={setStars}
          size="lg"
          accessibilityLabel="Stars"
        />
      </View>

      <TagGroup
        className="px-2"
        selectionMode="multiple"
        selectedKeys={tags}
        onSelectionChange={(keys) => setTags(new Set(keys) as Set<RatingTag>)}
      >
        <TagGroup.List>
          {RATING_TAG_LABELS.map((tag) => (
            <TagGroup.Item key={tag.id} id={tag.id}>
              {tag.label}
            </TagGroup.Item>
          ))}
        </TagGroup.List>
      </TagGroup>

      <TextField className="px-2">
        <Label>Anything else? (optional)</Label>
        <TextArea
          value={comment}
          onChangeText={setComment}
          maxLength={COMMENT_MAX}
          placeholder={`What went well with ${ownerFirstName}?`}
        />
      </TextField>

      <View className="gap-4">
        <Typography type="body-sm" color="muted" align="center">
          Only the Tinkroo team sees this.
        </Typography>
        <Host
          matchContents={{ vertical: true }}
          seedColor={accent}
          style={{ width: "100%" }}
        >
          <Button
            variant="filled"
            disabled={stars === 0 || isPending}
            onPress={send}
            modifiers={large}
          >
            <Text style={{ width: "100%" }} modifiers={fullWidth}>
              {isPending ? "Sending…" : "Send"}
            </Text>
          </Button>
        </Host>
      </View>
    </View>
  );
}
