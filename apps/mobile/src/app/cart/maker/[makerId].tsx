import { Button, Text } from "@expo/ui";
import { controlSize, frame } from "@expo/ui/swift-ui/modifiers";
import { Host } from "@mobile/components/host";
import { MAX_OWNERS_FIRST_ROUND } from "@mobile/data/mock";
import { toOwner } from "@mobile/data/orders";
import { useProfile } from "@mobile/data/profile";
import { useTRPC } from "@mobile/lib/trpc";
import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import {
  Avatar,
  CloseButton,
  ListGroup,
  Separator,
  SkeletonGroup,
  Typography,
  useThemeColor,
} from "heroui-native";
import { EmptyState } from "heroui-native-pro";
import { Fragment } from "react";
import { Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** Large native control size for the filled primary button. */
const large = Platform.OS === "ios" ? [controlSize("large")] : [];

/** "Jun Hao T." -> "Jun Hao": first names only in copy. */
const firstName = (name: string) => name.replace(/ \S+\.$/, "");

export default function MakerProfileScreen() {
  const { makerId, state = "locked" } = useLocalSearchParams<{
    makerId: string;
    /** The maker's row on Choose makers: picked, open to pick, full or locked. */
    state?: "picked" | "open" | "full" | "locked";
  }>();
  const trpc = useTRPC();
  const insets = useSafeAreaInsets();
  const [accent, muted] = useThemeColor(["accent", "muted"]);
  const { profile } = useProfile();
  const maker = useQuery(
    trpc.makers.byId.queryOptions({
      id: makerId,
      postalCode: profile?.postalCode,
    }),
  );

  if (maker.isLoading) {
    return (
      <ScrollView
        className="bg-background"
        contentContainerClassName="w-full max-w-2xl self-center p-4 pt-6"
      >
        <SkeletonGroup
          accessible
          accessibilityLabel="Loading the Maker's profile"
          className="gap-4"
        >
          <View className="flex-row items-center gap-4">
            <SkeletonGroup.Item className="size-16 rounded-full" />
            <View className="flex-1 gap-2">
              <SkeletonGroup.Item className="h-6 w-1/2 rounded-md" />
              <SkeletonGroup.Item className="h-4 w-2/3 rounded-md" />
            </View>
          </View>
          <ListGroup>
            {[0, 1].map((index) => (
              <Fragment key={index}>
                {index > 0 ? <Separator className="mx-4" /> : null}
                <ListGroup.Item>
                  <ListGroup.ItemContent className="gap-2">
                    <SkeletonGroup.Item className="h-4 w-1/3 rounded-md" />
                    <SkeletonGroup.Item className="h-3 w-1/4 rounded-md" />
                  </ListGroup.ItemContent>
                </ListGroup.Item>
              </Fragment>
            ))}
          </ListGroup>
        </SkeletonGroup>
      </ScrollView>
    );
  }

  if (maker.error || !maker.data) {
    return (
      <ScrollView
        className="bg-background"
        contentContainerClassName="flex-grow justify-center p-4"
      >
        <EmptyState>
          <EmptyState.Header>
            <EmptyState.Media variant="icon">
              <SymbolView
                name={{ ios: "person.crop.circle", android: "account_circle" }}
                size={26}
                tintColor={muted}
              />
            </EmptyState.Media>
            <EmptyState.Title className="font-semibold">
              {maker.error
                ? "Couldn’t load this Maker"
                : "This Maker isn’t available"}
            </EmptyState.Title>
            <EmptyState.Description>
              {maker.error
                ? "Check your connection and try again."
                : "Choose another Maker from the list."}
            </EmptyState.Description>
          </EmptyState.Header>
          {maker.error ? (
            <EmptyState.Content>
              <Host matchContents seedColor={accent}>
                <Button
                  variant="filled"
                  label="Try again"
                  disabled={maker.isFetching}
                  onPress={() => maker.refetch()}
                  modifiers={large}
                />
              </Host>
            </EmptyState.Content>
          ) : null}
        </EmptyState>
      </ScrollView>
    );
  }

  const owner = toOwner(maker.data);
  const name = owner.displayName ?? owner.name;
  const shortName = owner.displayName ?? firstName(owner.name);
  const printers = owner.printers ?? [];
  const stock = owner.stock ?? [];

  // Zeros read as a warning; a maker with no orders yet is just new.
  const stats = [
    owner.prints > 0
      ? { value: String(owner.prints), label: "orders done" }
      : { value: "New Maker", label: "first orders soon" },
    ...(owner.makerSince
      ? [{ value: owner.makerSince, label: "making since" }]
      : []),
  ];
  // One row of swatches for every material, as the board shows it.
  const swatches = [
    ...new Map(
      stock.flatMap((item) => item.colours).map((c) => [c.id, c]),
    ).values(),
  ];
  const materials = stock.map((item) => item.material).join(" and ");

  // Back to Choose makers with the choice; that screen keeps the selection.
  const choose = (picked: boolean) =>
    router.dismissTo({
      pathname: "/cart/choose-owners",
      params: {
        pick: owner.id,
        picked: picked ? "1" : "0",
        // eslint-disable-next-line react-hooks/purity -- only runs on press
        pickedAt: String(Date.now()),
      },
    });

  return (
    <View className="flex-1 bg-background">
      <ScrollView
        className="bg-background"
        contentContainerClassName="w-full max-w-2xl self-center gap-4 p-4 pt-6"
      >
        <View className="flex-row items-center gap-4">
          <Avatar size="lg" alt={name}>
            <Avatar.Fallback>{owner.initials}</Avatar.Fallback>
          </Avatar>
          <View className="flex-1 gap-1">
            <Typography.Heading type="h3" accessibilityRole="header">
              {name}
            </Typography.Heading>
            <Typography type="body-sm" color="muted">
              {owner.area}, {owner.distance} away
            </Typography>
          </View>
          <CloseButton
            accessibilityLabel="Close"
            onPress={() => router.back()}
          />
        </View>

        <ListGroup>
          {stats.map((stat, index) => (
            <Fragment key={stat.label}>
              {index > 0 ? <Separator className="mx-4" /> : null}
              <ListGroup.Item>
                <ListGroup.ItemContent>
                  <ListGroup.ItemTitle>{stat.value}</ListGroup.ItemTitle>
                  <ListGroup.ItemDescription>
                    {stat.label}
                  </ListGroup.ItemDescription>
                </ListGroup.ItemContent>
              </ListGroup.Item>
            </Fragment>
          ))}
        </ListGroup>

        {printers.length > 0 ? (
          <View className="gap-2">
            <Typography type="body-sm" color="muted" className="px-4">
              {printers.length === 1 ? "Printer" : "Printers"}
            </Typography>
            <ListGroup>
              {printers.map((printer, index) => (
                <Fragment key={`${printer.name}-${index}`}>
                  {index > 0 ? <Separator className="mx-4" /> : null}
                  <ListGroup.Item
                    accessibilityLabel={`${printer.name}, prints up to ${printer.size}`}
                  >
                    <ListGroup.ItemContent>
                      <ListGroup.ItemTitle>{printer.name}</ListGroup.ItemTitle>
                      <ListGroup.ItemDescription>
                        {`Up to ${printer.size}`}
                      </ListGroup.ItemDescription>
                    </ListGroup.ItemContent>
                  </ListGroup.Item>
                </Fragment>
              ))}
            </ListGroup>
          </View>
        ) : null}

        {swatches.length > 0 || owner.hours ? (
          <ListGroup>
            {swatches.length > 0 ? (
              <ListGroup.Item
                accessibilityLabel={`${materials} in ${swatches.map((c) => c.name).join(", ")}`}
              >
                <ListGroup.ItemContent>
                  <ListGroup.ItemTitle>{materials}</ListGroup.ItemTitle>
                  <ListGroup.ItemDescription>
                    {swatches.map((c) => c.name).join(", ")}
                  </ListGroup.ItemDescription>
                </ListGroup.ItemContent>
              </ListGroup.Item>
            ) : null}
            {swatches.length > 0 && owner.hours ? (
              <Separator className="mx-4" />
            ) : null}
            {owner.hours ? (
              <ListGroup.Item>
                <ListGroup.ItemContent>
                  <ListGroup.ItemTitle>Opening hours</ListGroup.ItemTitle>
                  <ListGroup.ItemDescription>
                    {owner.hours}
                  </ListGroup.ItemDescription>
                </ListGroup.ItemContent>
              </ListGroup.Item>
            ) : null}
          </ListGroup>
        ) : null}

        {state === "locked" ? (
          <Typography type="body-sm" color="muted">
            {shortName} can’t print everything in your cart, so you can’t pick
            them this time.
          </Typography>
        ) : null}
      </ScrollView>

      {state === "locked" ? null : (
        <View
          className="gap-2 border-t border-border bg-background px-4 pt-4"
          style={{ paddingBottom: insets.bottom + 16 }}
        >
          {state === "full" ? (
            <Typography type="body-sm" color="muted" align="center">
              You can pick up to {MAX_OWNERS_FIRST_ROUND}. Untick one to swap.
            </Typography>
          ) : null}
          <Host
            matchContents={{ vertical: true }}
            seedColor={accent}
            style={{ width: "100%", maxWidth: 640, alignSelf: "center" }}
          >
            <Button
              variant={state === "picked" ? "outlined" : "filled"}
              disabled={state === "full"}
              onPress={() => choose(state !== "picked")}
              modifiers={large}
            >
              <Text
                style={{ width: "100%" }}
                modifiers={
                  Platform.OS === "ios" ? [frame({ maxWidth: Infinity })] : []
                }
              >
                {state === "picked"
                  ? `Untick ${shortName}`
                  : `Pick ${shortName}`}
              </Text>
            </Button>
          </Host>
        </View>
      )}
    </View>
  );
}
