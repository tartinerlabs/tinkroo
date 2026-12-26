import { Button, Text } from "@expo/ui";
import { defaultMinSize } from "@expo/ui/jetpack-compose/modifiers";
import {
  contentShape,
  controlSize,
  frame,
  shapes,
} from "@expo/ui/swift-ui/modifiers";
import { CloseToolbar } from "@mobile/components/header-actions";
import { Host } from "@mobile/components/host";
import { ModelTile } from "@mobile/components/model-tile";
import { useWays, WayList } from "@mobile/components/ways-to-add";
import { useCart } from "@mobile/data/cart";
import { colourOf } from "@mobile/data/mock";
import { useProfile } from "@mobile/data/profile";
import type { CartLine, SavedModel } from "@mobile/data/types";
import { authClient } from "@mobile/lib/auth-client";
import { pickModelFile, useModelFileUpload } from "@mobile/lib/model-upload";
import { useToast } from "@mobile/lib/use-toast";
import { formatBytes } from "@web/lib/format";
import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import {
  Card,
  Separator,
  SkeletonGroup,
  Typography,
  useThemeColor,
} from "heroui-native";
import { EmptyState, NumberStepper } from "heroui-native-pro";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Platform,
  ScrollView,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** Stepper buttons are 38pt: 44pt touch on iOS, 48dp on Android. */
const stepperSlop = Platform.OS === "android" ? 5 : 3;

export default function CartScreen() {
  const { lines, isLoaded, isError, refetch, remove, setQty, setFile, upsert } =
    useCart();
  const uploadModelFile = useModelFileUpload();
  const { toast } = useToast();
  // The line whose file is uploading, if any.
  const [uploading, setUploading] = useState<string>();
  const {
    profile,
    isLoaded: isProfileLoaded,
    isError: isProfileError,
  } = useProfile();
  const { data: session, isPending: isSessionPending } =
    authClient.useSession();
  const loggedIn = !!session?.user;
  // Set when Choose makers asked for a login, to carry on once it's done.
  const isWaitingForLogin = useRef(false);
  const insets = useSafeAreaInsets();
  const ways = useWays();
  const [accent, link, muted, foreground] = useThemeColor([
    "accent",
    "link",
    "muted",
    "foreground",
  ]);
  const largeButton = Platform.OS === "ios" ? [controlSize("large")] : [];

  const chooseMakers = () =>
    // The first time, ask where they'll collect before listing makers. When
    // their postal code couldn't load, that screen says so.
    profile || isProfileError
      ? router.push("/cart/choose-owners")
      : router.push({ pathname: "/postal-code", params: { next: "choose" } });

  // Runs after every render, so it sees the login as soon as it lands.
  useEffect(() => {
    if (!isWaitingForLogin.current || !loggedIn) return;
    isWaitingForLogin.current = false;
    // The account's own cart may have lines still waiting for a file.
    if (lines.every((l) => l.file)) chooseMakers();
  });

  // Sending to Makers needs an account; the cart itself doesn't.
  const onChooseMakers = () => {
    if (loggedIn) return chooseMakers();
    isWaitingForLogin.current = true;
    router.push({ pathname: "/login", params: { reason: "cart" } });
  };

  // Each line carries its model, so it stays even if removed from Saved.
  const items = lines.map((line) => ({
    line,
    model: line.model,
    colour: colourOf(line.colourId),
  }));

  const pieces = items.reduce((sum, { line }) => sum + line.qty, 0);
  const missingFiles = lines.filter((l) => !l.file).length;

  const addFile = async (modelId: string, name: string) => {
    // Files are kept with the account, so log in first.
    if (!loggedIn) {
      router.push({ pathname: "/login", params: { reason: "cart" } });
      return;
    }
    const picked = await pickModelFile();
    if (!picked) return;
    if ("error" in picked) {
      toast.show({ label: picked.error });
      return;
    }
    setUploading(modelId);
    const result = await uploadModelFile(picked);
    setUploading(undefined);
    if ("error" in result) {
      toast.show({ label: result.error });
      return;
    }
    setFile(modelId, result.file);
    toast.show({ label: `Added the file for ${name}` });
  };
  const openSource = (model: SavedModel) =>
    model.url &&
    Linking.openURL(model.url).catch(() =>
      toast.show({ label: `Couldn't open ${model.source}` }),
    );

  // No confirm: the toast offers Undo, as Saved does. Undo puts the line
  // back with its file and options.
  const removeLine = (line: CartLine) => {
    remove(line.modelId);
    toast.show({
      label: `Removed ${line.model.name} from your cart`,
      actionLabel: "Undo",
      // Longer than the 4 s default, so there is time to reach Undo.
      duration: 8000,
      onActionPress: ({ hide }) => {
        upsert(line);
        hide();
      },
    });
  };

  /** Gives the small text buttons a 44pt tap target. */
  const tapTarget =
    Platform.OS === "ios"
      ? [frame({ minHeight: 44 }), contentShape(shapes.rectangle())]
      : [];
  /** Material's 48dp minimum for the same buttons on Android. */
  const buttonTarget =
    Platform.OS === "android" ? [defaultMinSize({ minHeight: 48 })] : [];

  if (isError) {
    return (
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        className="bg-background"
        contentContainerClassName="w-full max-w-2xl self-center p-4 pt-8"
      >
        <CloseToolbar label="Close" />
        <EmptyState>
          <EmptyState.Header>
            <EmptyState.Media variant="icon">
              <SymbolView
                name={{ ios: "wifi.exclamationmark", android: "wifi_off" }}
                size={26}
                tintColor={muted}
              />
            </EmptyState.Media>
            <EmptyState.Title className="font-semibold">
              Couldn&apos;t load your cart
            </EmptyState.Title>
            <EmptyState.Description>
              Check your connection and try again.
            </EmptyState.Description>
          </EmptyState.Header>
          <EmptyState.Content>
            <Host matchContents seedColor={accent}>
              <Button
                variant="filled"
                label="Try again"
                modifiers={largeButton}
                onPress={refetch}
              />
            </Host>
          </EmptyState.Content>
        </EmptyState>
      </ScrollView>
    );
  }

  if (items.length === 0 && !isLoaded) {
    return (
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        className="bg-background"
        contentContainerClassName="w-full max-w-2xl self-center p-4"
      >
        <CloseToolbar label="Close" />
        <SkeletonGroup
          accessible
          accessibilityLabel="Loading your cart"
          className="gap-4"
        >
          <SkeletonGroup.Item className="h-4 w-3/4 rounded-md" />
          <Card>
            <Card.Body className="gap-4">
              {[0, 1].map((index) => (
                <View key={index} className="gap-4">
                  {index > 0 ? <Separator /> : null}
                  <View className="flex-row gap-2">
                    <SkeletonGroup.Item className="size-21 rounded-xl" />
                    <View className="flex-1 gap-2">
                      <SkeletonGroup.Item className="h-4 w-3/4 rounded-md" />
                      <SkeletonGroup.Item className="h-3 w-1/2 rounded-md" />
                    </View>
                  </View>
                </View>
              ))}
            </Card.Body>
          </Card>
        </SkeletonGroup>
      </ScrollView>
    );
  }

  if (items.length === 0) {
    return (
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        className="bg-background"
        contentContainerClassName="w-full max-w-2xl self-center p-4 pt-8 gap-6"
      >
        <CloseToolbar label="Close" />
        <EmptyState>
          <EmptyState.Header>
            <EmptyState.Media variant="icon">
              <SymbolView
                name={{ ios: "cart", android: "shopping_cart" }}
                size={26}
                tintColor={muted}
              />
            </EmptyState.Media>
            <EmptyState.Title className="font-semibold">
              Your cart is empty
            </EmptyState.Title>
            <EmptyState.Description>
              Add a model to get started. One Maker prints everything in your
              cart as one request: one pickup, one chat.
            </EmptyState.Description>
          </EmptyState.Header>
        </EmptyState>
        <WayList ways={ways} />
      </ScrollView>
    );
  }

  return (
    <View className="flex-1 bg-background">
      <CloseToolbar label="Close" />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        className="bg-background"
        contentContainerClassName="w-full max-w-2xl self-center p-4 gap-4"
      >
        <Typography.Paragraph color="muted">
          One Maker prints all of it. One pickup, one chat.
        </Typography.Paragraph>

        <Card accessibilityLabel="Models in your cart">
          <Card.Body className="gap-4">
            {items.map(({ line, model, colour }, index) => (
              <View key={line.modelId} className="gap-4">
                {index > 0 ? <Separator /> : null}
                <View className="flex-row gap-2">
                  <ModelTile image={model.image} hex={colour.hex} size={84} />
                  <View className="flex-1 gap-1">
                    <Typography weight="semibold">{model.name}</Typography>
                    <View className="flex-row items-center gap-2">
                      <View
                        accessible={false}
                        className="size-2.5 rounded-full border border-border"
                        style={{ backgroundColor: colour.hex }}
                      />
                      <Typography type="body-sm" color="muted">
                        {line.material} · {colour.name}
                      </Typography>
                    </View>
                    {line.file ? (
                      <Typography
                        type="body-sm"
                        color="muted"
                        numberOfLines={1}
                      >
                        {`${line.file.name} · ${formatBytes(line.file.sizeBytes)}`}
                      </Typography>
                    ) : uploading === line.modelId ? (
                      <View className="flex-row items-center gap-2">
                        <ActivityIndicator accessible={false} />
                        <Typography type="body-sm" color="muted">
                          Uploading your file…
                        </Typography>
                      </View>
                    ) : (
                      <View className="gap-1">
                        <View className="flex-row items-center gap-2">
                          <Typography type="body-sm" className="text-warning">
                            Model file needed
                          </Typography>
                          <Host
                            matchContents
                            seedColor={link}
                            accessible
                            accessibilityRole="button"
                            accessibilityLabel={`Add file for ${model.name}`}
                          >
                            <Button
                              variant="text"
                              disabled={uploading !== undefined}
                              onPress={() => addFile(line.modelId, model.name)}
                            >
                              <Text
                                textStyle={{ color: link }}
                                modifiers={tapTarget}
                              >
                                Add file
                              </Text>
                            </Button>
                          </Host>
                        </View>
                        {model.url ? (
                          <>
                            <Typography type="body-sm" color="muted">
                              {`Download the model file from ${model.source}, then add it here.`}
                            </Typography>
                            <Host
                              matchContents
                              seedColor={link}
                              accessible
                              accessibilityRole="link"
                              accessibilityLabel={`Open ${model.name} on ${model.source}`}
                            >
                              <Button
                                variant="text"
                                modifiers={buttonTarget}
                                onPress={() => openSource(model)}
                              >
                                <Text
                                  textStyle={{ color: link }}
                                  modifiers={tapTarget}
                                >
                                  {`Open on ${model.source}`}
                                </Text>
                              </Button>
                            </Host>
                          </>
                        ) : (
                          <Typography type="body-sm" color="muted">
                            Add the model file from your phone to send it to
                            Makers.
                          </Typography>
                        )}
                      </View>
                    )}
                    <View className="flex-row flex-wrap items-center justify-between gap-2">
                      <NumberStepper
                        value={line.qty}
                        onValueChange={(qty) => setQty(line.modelId, qty)}
                        minValue={1}
                        maxValue={20}
                        accessibilityLabel={`Quantity of ${model.name}`}
                      >
                        <NumberStepper.DecrementButton
                          accessibilityLabel={`One fewer ${model.name}`}
                          hitSlop={stepperSlop}
                        />
                        <NumberStepper.Value />
                        <NumberStepper.IncrementButton
                          accessibilityLabel={`One more ${model.name}`}
                          hitSlop={stepperSlop}
                        />
                      </NumberStepper>
                      <View className="flex-row items-center gap-4">
                        <Host
                          matchContents
                          seedColor={muted}
                          accessible
                          accessibilityRole="button"
                          accessibilityLabel={`Remove ${model.name}`}
                        >
                          <Button
                            variant="text"
                            modifiers={buttonTarget}
                            onPress={() => removeLine(line)}
                          >
                            <Text
                              textStyle={{ color: muted }}
                              modifiers={tapTarget}
                            >
                              Remove
                            </Text>
                          </Button>
                        </Host>
                        <Host
                          matchContents
                          seedColor={link}
                          accessible
                          accessibilityRole="button"
                          accessibilityLabel={`Edit ${model.name}`}
                        >
                          <Button
                            variant="text"
                            modifiers={buttonTarget}
                            onPress={() =>
                              router.push({
                                pathname: "/add-to-cart/[modelId]",
                                params: { modelId: model.id },
                              })
                            }
                          >
                            <Text
                              textStyle={{ color: link }}
                              modifiers={tapTarget}
                            >
                              Edit
                            </Text>
                          </Button>
                        </Host>
                      </View>
                    </View>
                  </View>
                </View>
              </View>
            ))}
          </Card.Body>
        </Card>

        <Card
          accessible
          accessibilityLabel="Price comes from the Maker. They quote one total when they accept, plus a S$ 0.50 service fee. You pay only if you agree, before they start printing."
        >
          <Card.Body className="flex-row gap-2">
            <SymbolView
              name={{ ios: "doc.plaintext", android: "receipt_long" }}
              size={20}
              tintColor={foreground}
            />
            <View className="flex-1 gap-1">
              <Card.Title>Price comes from the Maker</Card.Title>
              <Card.Description>
                They quote one total when they accept, plus a S$ 0.50 service
                fee. You pay only if you agree, before they start printing.
              </Card.Description>
            </View>
          </Card.Body>
        </Card>
      </ScrollView>

      <View
        className="border-t border-border bg-background px-4 pt-4"
        style={{ paddingBottom: insets.bottom + 16 }}
      >
        <View className="w-full max-w-2xl self-center gap-2">
          <Typography
            type="body-sm"
            color="muted"
            className="text-center"
            style={{ fontVariant: ["tabular-nums"] }}
          >
            {missingFiles > 0
              ? missingFiles === 1
                ? "Add the model file for 1 model to continue."
                : `Add the model files for ${missingFiles} models to continue.`
              : `${items.length} ${items.length === 1 ? "model" : "models"}, ${pieces} ${pieces === 1 ? "piece" : "pieces"}`}
          </Typography>
          <Host
            matchContents={{ vertical: true }}
            seedColor={accent}
            style={{ width: "100%" }}
          >
            <Button
              variant="filled"
              modifiers={largeButton}
              disabled={
                (!isProfileLoaded && !isProfileError) ||
                isSessionPending ||
                missingFiles > 0
              }
              onPress={onChooseMakers}
            >
              <Text
                style={{ width: "100%" }}
                modifiers={
                  Platform.OS === "ios" ? [frame({ maxWidth: Infinity })] : []
                }
              >
                Choose Makers
              </Text>
            </Button>
          </Host>
        </View>
      </View>
    </View>
  );
}
