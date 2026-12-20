import {
  Button,
  Host,
  Picker,
  Text,
  TextInput,
  useNativeState,
} from "@expo/ui";
import { Picker as SwiftPicker, Text as SwiftText } from "@expo/ui/swift-ui";
import {
  contentShape,
  controlSize,
  frame,
  pickerStyle,
  shapes,
  tag,
  textFieldStyle,
} from "@expo/ui/swift-ui/modifiers";
import { ModelTile } from "@mobile/components/model-tile";
import { colours, formatMinutes, materials, stock } from "@mobile/data/mock";
import { useCart, useSaved } from "@mobile/data/store";
import type { Material } from "@mobile/data/types";
import { authClient } from "@mobile/lib/auth-client";
import { router, Stack, useLocalSearchParams } from "expo-router";
import {
  ListGroup,
  RadioGroup,
  Typography,
  useThemeColor,
} from "heroui-native";
import { NumberStepper } from "heroui-native-pro";
import { useEffect, useRef, useState } from "react";
import { Linking, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export default function AddToCartScreen() {
  const { modelId } = useLocalSearchParams<{ modelId: string }>();
  const insets = useSafeAreaInsets();
  const { lines, upsert } = useCart();
  const saved = useSaved();
  const { data, isPending: isSessionPending } = authClient.useSession();
  // Logged in only when the session carries a user; the client can return
  // an object without one (e.g. when the API is unreachable).
  const session = data?.user ? data : null;
  // True once the login sheet is open for this add.
  const pendingAdd = useRef(false);

  const existing = lines.find((l) => l.modelId === modelId);
  // A cart line keeps its own copy, so it can be edited after leaving Saved.
  const model = existing?.model ?? saved.get(modelId);

  const [material, setMaterial] = useState<Material>(
    existing?.material ?? "PLA",
  );
  const [colourId, setColourId] = useState(
    existing?.colourId ??
      colours.find((c) => c.hex === model?.hex)?.id ??
      colours[0].id,
  );
  const [qty, setQty] = useState(existing?.qty ?? 1);
  const note = useNativeState(existing?.note ?? "");
  const [accent, link, fieldForeground, fieldPlaceholder] = useThemeColor([
    "accent",
    "link",
    "field-foreground",
    "field-placeholder",
  ]);

  const addLine = () => {
    if (!model) return;
    upsert({
      modelId: model.id,
      model,
      material,
      colourId,
      qty,
      note: note.get().trim() || undefined,
    });
  };

  // Runs after every render, so it sees the session as soon as it changes.
  useEffect(() => {
    if (!pendingAdd.current || !session) return;
    // Logged in with an add pending: add it, then show the cart.
    pendingAdd.current = false;
    addLine();
    router.dismissAll();
    router.navigate("/cart");
  });

  const cancel = (
    <Stack.Toolbar placement="left">
      <Stack.Toolbar.Button tintColor={link} onPress={() => router.back()}>
        Cancel
      </Stack.Toolbar.Button>
    </Stack.Toolbar>
  );

  if (!model && !saved.isLoaded) {
    return <View className="flex-1 bg-background">{cancel}</View>;
  }

  if (!model) {
    return (
      <View className="flex-1 bg-background p-4">
        {cancel}
        <Typography.Paragraph color="muted">
          This model is no longer in Saved.
        </Typography.Paragraph>
      </View>
    );
  }

  const colour = colours.find((c) => c.id === colourId) ?? colours[0];
  const makersInStock = stock[colour.id]?.[material] ?? 0;
  const materialHint = materials.find((m) => m.id === material)?.hint;
  /** Gives the small text buttons a 44pt tap target. */
  const tapTarget =
    Platform.OS === "ios"
      ? [frame({ minHeight: 44 }), contentShape(shapes.rectangle())]
      : [];

  const addToCart = () => {
    if (session) {
      addLine();
      router.back();
    } else {
      pendingAdd.current = true;
      router.push({ pathname: "/login", params: { reason: "cart" } });
    }
  };

  return (
    <View className="flex-1 bg-background">
      {cancel}
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        className="bg-background"
        contentContainerClassName="p-4 gap-6"
      >
        <View className="flex-row items-center gap-4">
          <ModelTile image={model.image} hex={colour.hex} size={112} />
          <View className="flex-1 gap-1">
            <Typography.Heading type="h4">{model.name}</Typography.Heading>
            <Typography.Paragraph type="body-sm" color="muted">
              {model.size ? `${model.source} · ${model.size}` : model.source}
            </Typography.Paragraph>
            {model.fit ? (
              <Typography.Paragraph
                type="body-sm"
                color={model.fit.ok ? "muted" : undefined}
                className={model.fit.ok ? undefined : "text-warning"}
              >
                {model.fit.message}
              </Typography.Paragraph>
            ) : null}
            {model.url ? (
              <View className="items-start">
                <Host
                  matchContents
                  seedColor={link}
                  accessible
                  accessibilityRole="link"
                  accessibilityLabel={`Open ${model.name} on ${model.source}`}
                >
                  <Button
                    variant="text"
                    onPress={() => model.url && Linking.openURL(model.url)}
                  >
                    <Text textStyle={{ color: link }} modifiers={tapTarget}>
                      Open link
                    </Text>
                  </Button>
                </Host>
              </View>
            ) : null}
          </View>
        </View>

        <View className="gap-2">
          <Typography type="body-sm" color="muted">
            Material
          </Typography>
          {Platform.OS === "ios" ? (
            <Host
              matchContents={{ vertical: true }}
              seedColor={accent}
              style={{ width: "100%" }}
            >
              <SwiftPicker
                label="Material"
                selection={material}
                onSelectionChange={(value: Material) => setMaterial(value)}
                modifiers={[pickerStyle("segmented")]}
              >
                {materials.map((m) => (
                  <SwiftText key={m.id} modifiers={[tag(m.id)]}>
                    {m.label}
                  </SwiftText>
                ))}
              </SwiftPicker>
            </Host>
          ) : (
            <Host matchContents seedColor={accent}>
              <Picker
                selectedValue={material}
                onValueChange={setMaterial}
                appearance="menu"
                accessibilityLabel="Material"
              >
                {materials.map((m) => (
                  <Picker.Item key={m.id} label={m.label} value={m.id} />
                ))}
              </Picker>
            </Host>
          )}
          <Typography.Paragraph type="body-sm" color="muted">
            {materialHint}
          </Typography.Paragraph>
        </View>

        <View className="gap-4">
          <Typography type="body-sm" color="muted">
            Colour · {colour.name}
          </Typography>
          <RadioGroup
            className="flex-row flex-wrap gap-2"
            value={colourId}
            onValueChange={setColourId}
          >
            {colours.map((c) => (
              <RadioGroup.Item
                key={c.id}
                value={c.id}
                accessibilityLabel={c.name}
              >
                {({ isSelected }) => (
                  <View
                    className={`size-12 items-center justify-center rounded-full bg-surface ${isSelected ? "border-2 border-accent" : "border border-border"}`}
                  >
                    <View
                      className="size-9 rounded-full border border-border"
                      // The filament colour itself (data, not a theme colour).
                      style={{ backgroundColor: c.hex }}
                    />
                  </View>
                )}
              </RadioGroup.Item>
            ))}
          </RadioGroup>
          <Typography.Paragraph type="body-sm" color="muted">
            {makersInStock} {makersInStock === 1 ? "maker" : "makers"} near you
            stock {material} {colour.name}
          </Typography.Paragraph>
        </View>

        <View className="gap-2">
          <ListGroup>
            <ListGroup.Item disabled>
              <ListGroup.ItemContent>
                <ListGroup.ItemTitle>Quantity</ListGroup.ItemTitle>
              </ListGroup.ItemContent>
              <NumberStepper
                value={qty}
                onValueChange={setQty}
                minValue={1}
                maxValue={20}
              >
                {/* 38pt buttons; hitSlop brings the touch target to 44pt. */}
                <NumberStepper.DecrementButton
                  accessibilityLabel="One fewer"
                  hitSlop={3}
                />
                <NumberStepper.Value />
                <NumberStepper.IncrementButton
                  accessibilityLabel="One more"
                  hitSlop={3}
                />
              </NumberStepper>
            </ListGroup.Item>
          </ListGroup>
          {(model.parts ?? 0) > 1 && (
            <Typography.Paragraph type="body-sm" color="muted">
              Each set is all {model.parts} parts.
            </Typography.Paragraph>
          )}
        </View>

        <View className="gap-2">
          <Typography type="body-sm" color="muted">
            Note for the maker (optional)
          </Typography>
          <Host
            matchContents={{ vertical: true }}
            seedColor={accent}
            style={{ width: "100%" }}
          >
            <TextInput
              value={note}
              multiline
              numberOfLines={3}
              placeholder="For example: matte finish if you have it"
              accessibilityLabel="Note for the maker"
              placeholderTextColor={fieldPlaceholder}
              selectionColor={accent}
              cursorColor={accent}
              style={{ width: "100%" }}
              modifiers={
                Platform.OS === "ios" ? [textFieldStyle("roundedBorder")] : []
              }
              textStyle={{ color: fieldForeground }}
            />
          </Host>
        </View>

        <Typography.Paragraph type="body-sm" color="muted">
          The maker tells you the price before they start. You don&apos;t pay
          anything now.
        </Typography.Paragraph>
      </ScrollView>

      <View
        className="gap-2 border-t border-border bg-background px-4 pt-4"
        style={{ paddingBottom: insets.bottom + 16 }}
      >
        <Typography type="body-xs" color="muted" align="center">
          {model.grams != null && model.minutes != null
            ? `About ${model.grams * qty} g of filament · about ${formatMinutes(model.minutes * qty)} printing`
            : "The maker checks the size and print time from the link."}
        </Typography>
        <Host
          matchContents={{ vertical: true }}
          seedColor={accent}
          style={{ width: "100%" }}
        >
          {/* Disabled until we know whether there's a session. */}
          <Button
            variant="filled"
            disabled={isSessionPending}
            onPress={addToCart}
            modifiers={Platform.OS === "ios" ? [controlSize("large")] : []}
          >
            <Text
              style={{ width: "100%" }}
              modifiers={
                Platform.OS === "ios" ? [frame({ maxWidth: Infinity })] : []
              }
            >
              {existing ? "Update cart" : `Add ${qty} to cart`}
            </Text>
          </Button>
        </Host>
      </View>
    </View>
  );
}
