import { Button, Icon, Row, Text } from "@expo/ui";
import {
  contentShape,
  controlSize,
  frame,
  shapes,
} from "@expo/ui/swift-ui/modifiers";
import { MenuToolbar } from "@mobile/components/header-actions";
import { Host } from "@mobile/components/host";
import { ModelTile } from "@mobile/components/model-tile";
import { useCart } from "@mobile/data/cart";
import { isIdeaWithoutFile } from "@mobile/data/mock";
import { useSaved } from "@mobile/data/saved";
import { pickPhoto } from "@mobile/lib/photo";
import { useToast } from "@mobile/lib/use-toast";
import { formatMinutes } from "@web/lib/format";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import { ListGroup, Separator, Typography, useThemeColor } from "heroui-native";
import { Fragment } from "react";
import { Alert, Linking, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const fullWidth = Platform.OS === "ios" ? [frame({ maxWidth: Infinity })] : [];
const largeButton = Platform.OS === "ios" ? [controlSize("large")] : [];
/** Gives the small text buttons a 44pt tap target. */
const tapTarget =
  Platform.OS === "ios"
    ? [frame({ minHeight: 44 }), contentShape(shapes.rectangle())]
    : [];

export default function ModelDetailScreen() {
  const { modelId } = useLocalSearchParams<{ modelId: string }>();
  const insets = useSafeAreaInsets();
  const { toast } = useToast();
  const saved = useSaved();
  const { lines } = useCart();
  const [accent, link, success, warning, muted] = useThemeColor([
    "accent",
    "link",
    "success",
    "warning",
    "muted",
  ]);

  const line = lines.find((l) => l.modelId === modelId);
  const isSaved = saved.has(modelId);
  // A cart line keeps its own copy, so the page still works after Saved drops it.
  const model = saved.get(modelId) ?? line?.model;

  if (!model) {
    return (
      <View className="flex-1 bg-background p-4">
        {saved.isLoaded ? (
          <Typography.Paragraph color="muted">
            This model is no longer in Saved.
          </Typography.Paragraph>
        ) : null}
      </View>
    );
  }

  const canOrder = Boolean(line) || !isIdeaWithoutFile(model);
  // Saved from a link: nothing was fetched, so size and fit are unknown.
  const isLinkOnly = Boolean(model.url) && !model.size && !model.fit;

  const openCart = () =>
    router.push({
      pathname: "/add-to-cart/[modelId]",
      params: { modelId: model.id },
    });

  const openSource = () =>
    model.url &&
    Linking.openURL(model.url).catch(() =>
      toast.show({ label: `Couldn't open ${model.source}` }),
    );

  // Alert.prompt is iOS-only, so Android renames on a small form screen.
  const rename = () =>
    Platform.OS !== "ios"
      ? router.push({
          pathname: "/rename/[modelId]",
          params: { modelId: model.id },
        })
      : Alert.prompt(
          "Rename model",
          undefined,
          [
            { text: "Cancel", style: "cancel" },
            {
              text: "Save",
              onPress: (name?: string) => saved.rename(model.id, name ?? ""),
            },
          ],
          "plain-text",
          model.name,
        );

  // Ideas open here unsaved; saving is the customer's choice.
  const save = () => {
    saved.add({ ...model, isNew: true });
    toast.show({ label: `Saved ${model.name}` });
  };

  // No confirm: the toast offers Undo instead, as on the Saved grid.
  const remove = () => {
    const index = saved.models.findIndex((m) => m.id === model.id);
    saved.remove(model.id);
    router.back();
    toast.show({
      label: line
        ? "Removed from Saved. It stays in your cart."
        : "Removed from Saved",
      actionLabel: "Undo",
      // Longer than the 4 s default, so there is time to reach Undo.
      duration: 8000,
      onActionPress: ({ hide }) => {
        saved.restore(model, index);
        hide();
      },
    });
  };

  // Links come without a photo, so the customer can add their own.
  // Shrunk to a data URL, so it can be kept in the account.
  const addPhoto = async () => {
    try {
      const photo = await pickPhoto("library");
      if (photo) saved.setImage(model.id, photo);
    } catch {
      toast.show({ label: "Couldn't use that photo. Try another one." });
    }
  };

  const facts = [
    model.size
      ? {
          label: "Size",
          value: model.size,
          icon: { ios: "ruler", android: "straighten" } as const,
        }
      : null,
    model.minutes != null
      ? {
          label: "Print time",
          value: `About ${formatMinutes(model.minutes)} each`,
          icon: { ios: "clock", android: "schedule" } as const,
        }
      : null,
  ].filter((fact) => fact !== null);

  return (
    <View className="flex-1 bg-background">
      {/* Named for screen readers, which otherwise read "RNSScreen"; the
          header stays empty because the name is the page's heading. */}
      <Stack.Screen options={{ title: model.name }} />
      {/* An unsaved idea has no actions, so no empty menu. */}
      {canOrder || isSaved || model.url ? (
        <MenuToolbar
          accessibilityLabel="Model actions"
          items={[
            {
              label: line ? "Change in cart" : "Add to cart",
              icon: "cart",
              hidden: !canOrder,
              onPress: openCart,
            },
            {
              label: "Rename",
              icon: "pencil",
              hidden: !isSaved,
              onPress: rename,
            },
            {
              label: `Open on ${model.source}`,
              icon: "safari",
              hidden: !model.url,
              onPress: openSource,
            },
            {
              label: "Remove from Saved",
              icon: "trash",
              destructive: true,
              hidden: !isSaved,
              onPress: remove,
            },
          ]}
        />
      ) : null}

      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        className="bg-background"
        contentContainerClassName="w-full max-w-2xl self-center p-4 gap-6"
      >
        <View
          accessible={false}
          importantForAccessibility="no-hide-descendants"
        >
          <ModelTile
            image={model.image}
            hex={model.hex}
            size="fill"
            kind={model.url ? "link" : "file"}
          />
        </View>
        {isLinkOnly && !model.image && model.url && isSaved ? (
          <View className="items-start">
            <Host matchContents seedColor={link}>
              <Button
                variant="outlined"
                onPress={() =>
                  addPhoto().catch(() =>
                    toast.show({
                      label: "Couldn’t add the photo. Try again.",
                    }),
                  )
                }
              >
                <Row spacing={8} alignment="center">
                  <Icon name="camera" size={15} />
                  <Text>Add a photo</Text>
                </Row>
              </Button>
            </Host>
          </View>
        ) : null}

        <View className="items-start gap-1">
          <Typography.Heading type="h3" accessibilityRole="header">
            {model.name}
          </Typography.Heading>
          {model.url ? (
            <Host
              matchContents
              seedColor={link}
              accessible
              accessibilityRole="link"
              accessibilityLabel={`Open ${model.name} on ${model.source}`}
            >
              <Button variant="text" onPress={openSource}>
                <Text textStyle={{ color: link }} modifiers={tapTarget}>
                  {isLinkOnly
                    ? `Open on ${model.source}`
                    : `From ${model.source}`}
                </Text>
              </Button>
            </Host>
          ) : (
            <Typography.Paragraph type="body-sm" color="muted">
              From {model.source}
            </Typography.Paragraph>
          )}
        </View>

        {isLinkOnly ? (
          <Typography.Paragraph type="body-sm" color="muted">
            Links don&apos;t tell us the size. The Maker you pick opens the link
            and checks it fits before accepting.
          </Typography.Paragraph>
        ) : facts.length > 0 || model.fit ? (
          <ListGroup>
            {facts.map((fact, i) => (
              <Fragment key={fact.label}>
                {i > 0 ? <Separator className="mx-4" /> : null}
                <ListGroup.Item>
                  <ListGroup.ItemPrefix>
                    <SymbolView
                      name={fact.icon}
                      size={18}
                      tintColor={muted}
                      accessible={false}
                    />
                  </ListGroup.ItemPrefix>
                  <ListGroup.ItemContent>
                    <ListGroup.ItemTitle>{fact.label}</ListGroup.ItemTitle>
                  </ListGroup.ItemContent>
                  <ListGroup.ItemSuffix>
                    <Typography color="muted" className="tabular-nums">
                      {fact.value}
                    </Typography>
                  </ListGroup.ItemSuffix>
                </ListGroup.Item>
              </Fragment>
            ))}
            {model.fit ? (
              <>
                {facts.length > 0 ? <Separator className="mx-4" /> : null}
                <ListGroup.Item>
                  <ListGroup.ItemPrefix>
                    <SymbolView
                      name={
                        model.fit.ok
                          ? {
                              ios: "checkmark.circle.fill",
                              android: "check_circle",
                            }
                          : {
                              ios: "exclamationmark.triangle.fill",
                              android: "warning",
                            }
                      }
                      size={18}
                      tintColor={model.fit.ok ? success : warning}
                      accessible={false}
                    />
                  </ListGroup.ItemPrefix>
                  <ListGroup.ItemContent>
                    <ListGroup.ItemTitle>
                      {model.fit.message}
                    </ListGroup.ItemTitle>
                  </ListGroup.ItemContent>
                </ListGroup.Item>
              </>
            ) : null}
          </ListGroup>
        ) : null}
      </ScrollView>

      <View
        className="w-full border-t border-border bg-background px-4 pt-4"
        style={{ paddingBottom: insets.bottom + 16 }}
      >
        <View className="w-full max-w-2xl self-center gap-2">
          {canOrder ? (
            <Host
              matchContents={{ vertical: true }}
              seedColor={accent}
              style={{ width: "100%" }}
            >
              <Button
                variant="filled"
                onPress={openCart}
                modifiers={largeButton}
              >
                <Text style={{ width: "100%" }} modifiers={fullWidth}>
                  {line ? "Update cart" : "Add to cart"}
                </Text>
              </Button>
            </Host>
          ) : (
            <Typography.Paragraph type="body-sm" color="muted" align="center">
              There&apos;s no model file for this idea yet, so it can&apos;t be
              ordered.
            </Typography.Paragraph>
          )}
          {isSaved ? null : (
            <Host
              matchContents={{ vertical: true }}
              seedColor={accent}
              style={{ width: "100%" }}
            >
              <Button variant="outlined" onPress={save} modifiers={largeButton}>
                <Text style={{ width: "100%" }} modifiers={fullWidth}>
                  Save for later
                </Text>
              </Button>
            </Host>
          )}
        </View>
      </View>
    </View>
  );
}
