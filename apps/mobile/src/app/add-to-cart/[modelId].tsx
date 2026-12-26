import { Button, Text, TextInput, useNativeState } from "@expo/ui";
import {
  Text as ComposeText,
  SegmentedButton,
  SingleChoiceSegmentedButtonRow,
} from "@expo/ui/jetpack-compose";
import { fillMaxWidth } from "@expo/ui/jetpack-compose/modifiers";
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
import { useFieldStyle } from "@mobile/components/field-style";
import { CloseToolbar } from "@mobile/components/header-actions";
import { Host } from "@mobile/components/host";
import { ModelTile } from "@mobile/components/model-tile";
import { useCart } from "@mobile/data/cart";
import { colourOf, colours, formatMinutes, materials } from "@mobile/data/mock";
import { useSaved } from "@mobile/data/saved";
import type { Material } from "@mobile/data/types";
import { authClient } from "@mobile/lib/auth-client";
import { pickModelFile, useModelFileUpload } from "@mobile/lib/model-upload";
import { useTRPC } from "@mobile/lib/trpc";
import { useToast } from "@mobile/lib/use-toast";
import { useQuery } from "@tanstack/react-query";
import type { UploadedFile } from "@web/lib/data/types";
import { formatBytes } from "@web/lib/format";
import { router, useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import {
  ListGroup,
  RadioGroup,
  Typography,
  useThemeColor,
} from "heroui-native";
import { NumberStepper } from "heroui-native-pro";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollView,
  type ScrollViewInstance,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** Stepper buttons are 38pt: 44pt touch on iOS, 48dp on Android. */
const stepperSlop = Platform.OS === "android" ? 5 : 3;

/** Longest note the server takes, and when to start counting down to it. */
const MAX_NOTE = 300;
const NOTE_WARNING = 250;
const NOTE_TOO_LONG = `The Maker only gets the first ${MAX_NOTE} characters.`;

export default function AddToCartScreen() {
  const fieldStyle = useFieldStyle();
  const { modelId } = useLocalSearchParams<{ modelId: string }>();
  const insets = useSafeAreaInsets();
  const { lines, upsert } = useCart();
  const saved = useSaved();

  const existing = lines.find((l) => l.modelId === modelId);
  // A cart line keeps its own copy, so it can be edited after leaving Saved.
  const model = existing?.model ?? saved.get(modelId);

  const { data: session } = authClient.useSession();
  const trpc = useTRPC();
  const { data: usual } = useQuery({
    ...trpc.settings.ordering.get.queryOptions(),
    enabled: !!session?.user && !existing,
  });

  // Unset until picked here, so their usual choices still fill in when they
  // load after the sheet opens.
  const [pickedMaterial, setMaterial] = useState<Material>();
  const [pickedColourId, setColourId] = useState<string>();
  const material: Material =
    pickedMaterial ??
    existing?.material ??
    materials.find((m) => m.id === usual?.usualMaterial?.toUpperCase())?.id ??
    "PLA";
  const colourId =
    pickedColourId ??
    existing?.colourId ??
    colours.find((c) => c.id === usual?.usualColourId)?.id ??
    colours.find((c) => c.hex === model?.hex)?.id ??
    colours[0].id;
  const [qty, setQty] = useState(existing?.qty ?? 1);
  const note = useNativeState(existing?.note ?? "");
  // The native note doesn't re-render, so track its length for the limit.
  const [noteLength, setNoteLength] = useState(existing?.note?.length ?? 0);
  const noteOver = noteLength - MAX_NOTE;
  const isNoteTooLong = noteOver > 0;
  // accessibilityLiveRegion reads the limit out on Android only.
  useEffect(() => {
    if (Platform.OS === "ios" && isNoteTooLong)
      AccessibilityInfo.announceForAccessibility(NOTE_TOO_LONG);
  }, [isNoteTooLong]);
  const scrollRef = useRef<ScrollViewInstance>(null);
  // The gap above this sheet, so the footer clears the keyboard. Measured from
  // the heights: inside a sheet, measureInWindow gives 0 for the top.
  const { height: windowHeight } = useWindowDimensions();
  const [topOffset, setTopOffset] = useState(0);
  const [isNoteFocused, setIsNoteFocused] = useState(false);
  // The note is last: once the keyboard is up, scroll it into view above
  // the footer.
  useEffect(() => {
    if (!isNoteFocused) return;
    const shown = Keyboard.addListener("keyboardDidShow", () =>
      scrollRef.current?.scrollToEnd(),
    );
    return () => shown.remove();
  }, [isNoteFocused]);
  const [file, setFile] = useState<UploadedFile | undefined>(existing?.file);
  const [isPending, startTransition] = useTransition();
  const uploadModelFile = useModelFileUpload();
  const { toast } = useToast();
  const [accent, link, fieldForeground, fieldPlaceholder, muted] =
    useThemeColor([
      "accent",
      "link",
      "field-foreground",
      "field-placeholder",
      "muted",
    ]);

  const addLine = () => {
    if (!model) return;
    upsert({
      modelId: model.id,
      model,
      material,
      colourId,
      qty,
      // Cut here, not with maxLength: Expo UI's maxLength drops the change
      // event for the last allowed character.
      note: note.get().trim().slice(0, MAX_NOTE).trim() || undefined,
      file,
    });
  };

  const chooseFile = async () => {
    // Files are kept with the account, so log in first.
    if (!session) {
      router.push({ pathname: "/login", params: { reason: "cart" } });
      return;
    }
    const picked = await pickModelFile();
    if (!picked) return;
    if ("error" in picked) {
      toast.show({ label: picked.error });
      return;
    }
    startTransition(async () => {
      const result = await uploadModelFile(picked);
      if ("error" in result) toast.show({ label: result.error });
      else setFile(result.file);
    });
  };

  const cancel = <CloseToolbar />;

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

  const colour = colourOf(colourId);
  const materialHint = materials.find((m) => m.id === material)?.hint;
  /** Gives the small text buttons a 44pt tap target. */
  const tapTarget =
    Platform.OS === "ios"
      ? [frame({ minHeight: 44 }), contentShape(shapes.rectangle())]
      : [];

  // No account needed: logged out, the cart stays on this phone.
  // Editing comes from the cart itself, so only a new line offers the way there.
  const addToCart = () => {
    addLine();
    router.back();
    if (existing) return;
    toast.show({
      label: "Added to cart",
      actionLabel: "View cart",
      onActionPress: ({ hide }) => {
        hide();
        router.push("/cart");
      },
    });
  };

  return (
    <KeyboardAvoidingView
      className="flex-1 bg-background"
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={topOffset}
      onLayout={(event) =>
        setTopOffset(windowHeight - event.nativeEvent.layout.height)
      }
    >
      <View className="flex-1">
        {cancel}
        <ScrollView
          ref={scrollRef}
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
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
              // Material's segmented buttons: both options in view, read out
              // as a choice rather than a text field.
              <Host
                matchContents={{ vertical: true }}
                seedColor={accent}
                style={{ width: "100%" }}
              >
                <SingleChoiceSegmentedButtonRow modifiers={[fillMaxWidth()]}>
                  {materials.map((m) => (
                    <SegmentedButton
                      key={m.id}
                      selected={material === m.id}
                      onClick={() => setMaterial(m.id)}
                    >
                      <SegmentedButton.Label>
                        <ComposeText>{m.label}</ComposeText>
                      </SegmentedButton.Label>
                    </SegmentedButton>
                  ))}
                </SingleChoiceSegmentedButtonRow>
              </Host>
            )}
            <Typography.Paragraph type="body-sm" color="muted">
              {materialHint}
            </Typography.Paragraph>
          </View>

          <View className="gap-2">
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
                      className={`size-12 items-center justify-center rounded-full bg-surface ${isSelected ? "border-2 border-accent" : "border border-field-border"}`}
                    >
                      <View
                        className="size-9 rounded-full border border-field-border"
                        // The filament colour itself (data, not a theme colour).
                        style={{ backgroundColor: c.hex }}
                      />
                    </View>
                  )}
                </RadioGroup.Item>
              ))}
            </RadioGroup>
            <Typography.Paragraph type="body-sm" color="muted">
              Makers near you confirm they have it when you send your request.
            </Typography.Paragraph>
          </View>

          <View className="gap-2">
            <ListGroup>
              <ListGroup.Item
                disabled={isPending}
                accessibilityRole="button"
                accessibilityLabel={
                  isPending
                    ? "Uploading your model file"
                    : file
                      ? `Model file ${file.name}. Choose another.`
                      : "Choose the model file"
                }
                onPress={chooseFile}
              >
                <ListGroup.ItemPrefix>
                  <SymbolView
                    name={{ ios: "doc", android: "description" }}
                    size={20}
                    tintColor={muted}
                    accessible={false}
                  />
                </ListGroup.ItemPrefix>
                <ListGroup.ItemContent>
                  <ListGroup.ItemTitle numberOfLines={1}>
                    {isPending
                      ? "Uploading…"
                      : (file?.name ?? "Choose the model file")}
                  </ListGroup.ItemTitle>
                  <ListGroup.ItemDescription>
                    {file && !isPending
                      ? `${formatBytes(file.sizeBytes)} · Tap to choose another`
                      : "STL, 3MF or OBJ, up to 100 MB"}
                  </ListGroup.ItemDescription>
                </ListGroup.ItemContent>
                {isPending ? (
                  <ActivityIndicator accessible={false} />
                ) : (
                  <ListGroup.ItemSuffix />
                )}
              </ListGroup.Item>
            </ListGroup>
            <Typography.Paragraph type="body-sm" color="muted">
              {file
                ? "Only the Maker who accepts your order can download it."
                : session
                  ? "You can also add it later from your cart."
                  : "Log in to add it, or add it later from your cart."}
            </Typography.Paragraph>
          </View>

          <View className="gap-2">
            <Typography type="body-sm" color="muted">
              Quantity
            </Typography>
            <View className="items-start">
              <NumberStepper
                value={qty}
                onValueChange={setQty}
                minValue={1}
                maxValue={20}
              >
                <NumberStepper.DecrementButton
                  accessibilityLabel="One fewer"
                  hitSlop={stepperSlop}
                />
                <NumberStepper.Value />
                <NumberStepper.IncrementButton
                  accessibilityLabel="One more"
                  hitSlop={stepperSlop}
                />
              </NumberStepper>
            </View>
            {(model.parts ?? 0) > 1 && (
              <Typography.Paragraph type="body-sm" color="muted">
                Each set is all {model.parts} parts.
              </Typography.Paragraph>
            )}
          </View>

          <View className="gap-2">
            <Typography type="body-sm" color="muted">
              Note for the Maker (optional)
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
                accessibilityLabel="Note for the Maker"
                onChangeText={(text) => setNoteLength(text.trim().length)}
                onFocus={() => setIsNoteFocused(true)}
                onBlur={() => setIsNoteFocused(false)}
                placeholderTextColor={fieldPlaceholder}
                selectionColor={accent}
                cursorColor={accent}
                style={fieldStyle}
                modifiers={
                  Platform.OS === "ios" ? [textFieldStyle("roundedBorder")] : []
                }
                textStyle={{ color: fieldForeground }}
              />
            </Host>
            {isNoteTooLong ? (
              <Typography.Paragraph
                type="body-sm"
                className="text-danger"
                accessibilityLiveRegion="polite"
              >
                {`${NOTE_TOO_LONG} Yours is ${noteOver} too long.`}
              </Typography.Paragraph>
            ) : noteLength >= NOTE_WARNING ? (
              <Typography.Paragraph type="body-sm" color="muted">
                {`${noteLength} of ${MAX_NOTE} characters`}
              </Typography.Paragraph>
            ) : null}
          </View>

          <Typography.Paragraph type="body-sm" color="muted">
            The Maker tells you the price before they start. You don&apos;t pay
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
              : "We measure your file to estimate each Maker’s price."}
          </Typography>
          <Host
            matchContents={{ vertical: true }}
            seedColor={accent}
            style={{ width: "100%" }}
          >
            <Button
              variant="filled"
              disabled={isPending}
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
    </KeyboardAvoidingView>
  );
}
