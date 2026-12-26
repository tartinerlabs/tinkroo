import { Button, Column, Text } from "@expo/ui";
import { controlSize } from "@expo/ui/swift-ui/modifiers";
import { AccountToolbar } from "@mobile/components/account-button";
import { Host } from "@mobile/components/host";
import { ModelTile } from "@mobile/components/model-tile";
import { useCart } from "@mobile/data/cart";
import { isIdeaWithoutFile } from "@mobile/data/mock";
import { useSaved } from "@mobile/data/saved";
import type { SavedModel } from "@mobile/data/types";
import { useToast } from "@mobile/lib/use-toast";
import brand from "@tinkroo/brand";
import * as DocumentPicker from "expo-document-picker";
import { Link, router, Stack } from "expo-router";
import { SymbolView } from "expo-symbols";
import {
  Button as HeroUIButton,
  PressableFeedback,
  SkeletonGroup,
  Typography,
  useThemeColor,
} from "heroui-native";
import { EmptyState } from "heroui-native-pro";
import {
  Alert,
  Linking,
  Platform,
  ScrollView,
  useWindowDimensions,
  View,
} from "react-native";

const NO_FILE =
  "There's no model file for this idea yet, so it can't be ordered.";

export default function SavedScreen() {
  const foreground = useThemeColor("foreground");
  const { lines } = useCart();
  const saved = useSaved();
  const { models: savedModels, isLoaded, isError } = saved;
  const { toast } = useToast();

  const inCart = new Set(lines.map((line) => line.modelId));

  // Two photos per row on phones, more on wider windows (iPad, which can also
  // be resized).
  const { width } = useWindowDimensions();
  const columns = width >= 1024 ? 4 : width >= 700 ? 3 : 2;
  const rows: (typeof savedModels)[] = [];
  for (let i = 0; i < savedModels.length; i += columns) {
    rows.push(savedModels.slice(i, i + columns));
  }

  const addModel = () => router.push("/add-model");

  const openCart = (model: SavedModel) =>
    router.push({
      pathname: "/add-to-cart/[modelId]",
      params: { modelId: model.id },
    });

  const openSource = (model: SavedModel) =>
    model.url &&
    Linking.openURL(model.url).catch(() =>
      toast.show({ label: `Couldn't open ${model.source}` }),
    );

  // Alert.prompt is iOS-only, so Android renames on a small form screen.
  const rename = (model: SavedModel) =>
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

  // The cart line keeps its own copy of the model, so it stays. No confirm:
  // the toast offers Undo instead.
  const remove = (model: SavedModel) => {
    const index = savedModels.findIndex((m) => m.id === model.id);
    saved.remove(model.id);
    toast.show({
      label: inCart.has(model.id)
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

  return (
    <>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        className="bg-background"
        contentContainerClassName="w-full max-w-5xl self-center p-4 gap-4"
      >
        {isError && savedModels.length === 0 ? (
          <SavedError onRetry={saved.refetch} />
        ) : !isLoaded && savedModels.length === 0 ? (
          <SkeletonGroup
            accessible
            accessibilityLabel="Loading Saved"
            className="gap-4"
          >
            {[0, 1].map((row) => (
              <View key={row} className="flex-row gap-2">
                {Array.from({ length: columns }, (_, i) => (
                  <View key={i} className="flex-1 gap-2">
                    <SkeletonGroup.Item className="aspect-square w-full rounded-2xl" />
                    <SkeletonGroup.Item className="mx-1 h-4 w-3/4 rounded-md" />
                    <SkeletonGroup.Item className="mx-1 h-3 w-1/2 rounded-md" />
                  </View>
                ))}
              </View>
            ))}
          </SkeletonGroup>
        ) : savedModels.length === 0 ? (
          <SavedEmpty />
        ) : (
          <View className="gap-4">
            {rows.map((row) => (
              <View key={row[0].id} className="flex-row gap-2">
                {row.map((model) => {
                  const isInCart = inCart.has(model.id);
                  const canOrder = isInCart || !isIdeaWithoutFile(model);
                  return (
                    <Link
                      key={model.id}
                      href={{
                        pathname: "/model/[modelId]",
                        params: { modelId: model.id },
                      }}
                      asChild
                    >
                      <Link.Trigger>
                        <PressableFeedback
                          className="flex-1 gap-2 rounded-2xl"
                          accessibilityRole="button"
                          accessibilityLabel={`${model.name}. ${isInCart ? "In cart." : canOrder ? (model.fit?.message ?? `From ${model.source}.`) : NO_FILE}`}
                          accessibilityHint="Shows the model's details. Touch and hold for more actions."
                        >
                          <ModelTile
                            image={model.image}
                            hex={model.hex}
                            size="fill"
                            kind={model.url ? "link" : "file"}
                          />
                          <View className="gap-1 px-1">
                            <Typography type="body-sm" weight="semibold">
                              {model.name}
                            </Typography>
                            <Typography type="body-xs" color="muted">
                              {isInCart
                                ? "In cart"
                                : canOrder
                                  ? (model.fit?.message ?? model.source)
                                  : NO_FILE}
                            </Typography>
                          </View>
                        </PressableFeedback>
                      </Link.Trigger>
                      <Link.Menu>
                        <Link.MenuAction
                          icon="cart"
                          hidden={!canOrder}
                          onPress={() => openCart(model)}
                        >
                          {isInCart ? "Change in cart" : "Add to cart"}
                        </Link.MenuAction>
                        <Link.MenuAction
                          icon="pencil"
                          onPress={() => rename(model)}
                        >
                          Rename
                        </Link.MenuAction>
                        <Link.MenuAction
                          icon="safari"
                          hidden={!model.url}
                          onPress={() => openSource(model)}
                        >
                          {`Open on ${model.source}`}
                        </Link.MenuAction>
                        <Link.MenuAction
                          icon="trash"
                          destructive
                          onPress={() => remove(model)}
                        >
                          Remove from Saved
                        </Link.MenuAction>
                      </Link.Menu>
                    </Link>
                  );
                })}
                {/* Keep a short last row's photos the same size. */}
                {Array.from({ length: columns - row.length }, (_, i) => (
                  <View key={i} className="flex-1" />
                ))}
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      {/* After the scroll view, so iOS still finds it first to inset it
          above the tab bar. */}
      <AccountToolbar>
        {Platform.OS === "android" ? (
          <Stack.Toolbar.View key="add">
            <HeroUIButton
              isIconOnly
              variant="ghost"
              accessibilityLabel="Add a model"
              onPress={addModel}
            >
              <SymbolView
                name={{ ios: "plus", android: "add" }}
                size={24}
                tintColor={foreground}
              />
            </HeroUIButton>
          </Stack.Toolbar.View>
        ) : (
          <Stack.Toolbar.Button
            icon="plus"
            separateBackground
            accessibilityLabel="Add a model"
            onPress={addModel}
          />
        )}
      </AccountToolbar>
    </>
  );
}

/** Model files a maker can slice. */
const MODEL_FILE = /\.(stl|3mf|obj)$/i;

/** The account's saved list didn't load, so it isn't shown as empty. */
function SavedError({ onRetry }: { onRetry: () => void }) {
  const [accent, muted] = useThemeColor(["accent", "muted"]);
  return (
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
          Couldn&apos;t load Saved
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
            modifiers={Platform.OS === "ios" ? [controlSize("large")] : []}
            onPress={onRetry}
          />
        </Host>
      </EmptyState.Content>
    </EmptyState>
  );
}

/** Nothing saved yet: say what Saved is for and how to fill it. */
function SavedEmpty() {
  const [accent, link, muted] = useThemeColor(["accent", "link", "muted"]);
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

  return (
    <EmptyState>
      <EmptyState.Header>
        <EmptyState.Media variant="icon">
          <SymbolView
            name={{ ios: "square.and.arrow.up", android: "share" }}
            size={26}
            tintColor={muted}
          />
        </EmptyState.Media>
        <EmptyState.Title accessibilityRole="header">
          Share a model to get it printed
        </EmptyState.Title>
        <EmptyState.Description>
          {`Open a model on Printables, MakerWorld or Thingiverse, tap Share and choose ${brand.name}. It lands here. You don't need an account to save models.`}
        </EmptyState.Description>
      </EmptyState.Header>
      <EmptyState.Content className="gap-1">
        <Host matchContents seedColor={accent}>
          <Column spacing={8}>
            <Button
              variant="outlined"
              label="Paste a link"
              onPress={() => router.push("/paste-link")}
            />
            <Button
              variant="outlined"
              label="Upload a file (STL, 3MF or OBJ)"
              onPress={() =>
                pickFile().catch(() =>
                  toast.show({ label: "Couldn’t open Files. Try again." }),
                )
              }
            />
          </Column>
        </Host>
        <Host matchContents seedColor={link}>
          <Button variant="text" onPress={() => router.push("/how-to-share")}>
            <Text textStyle={{ color: link }}>How to share a model</Text>
          </Button>
        </Host>
      </EmptyState.Content>
    </EmptyState>
  );
}
