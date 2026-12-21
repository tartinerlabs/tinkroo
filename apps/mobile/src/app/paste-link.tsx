import {
  Button,
  Text,
  TextInput,
  type TextInputRef,
  useNativeState,
} from "@expo/ui";
import {
  controlSize,
  frame,
  textFieldStyle,
} from "@expo/ui/swift-ui/modifiers";
import { useFieldStyle } from "@mobile/components/field-style";
import { CloseToolbar } from "@mobile/components/header-actions";
import { Host } from "@mobile/components/host";
import { useSaved } from "@mobile/data/store";
import {
  linkedModel,
  type ModelLink,
  parseModelLink,
} from "@mobile/lib/model-link";
import * as Clipboard from "expo-clipboard";
import { router, useLocalSearchParams } from "expo-router";
import { Typography, useThemeColor } from "heroui-native";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Platform, ScrollView, View } from "react-native";

const MAX_NAME = 80;

// Saves the link only: nothing is fetched from the model site. The customer
// names the model, starting from the name in the link when it has one.
export default function PasteLinkScreen() {
  const fieldStyle = useFieldStyle();
  const saved = useSaved();
  // Text shared from another app that couldn't be saved straight away: a
  // link with no name in it, or one that isn't a model link.
  const { text: shared = "" } = useLocalSearchParams<{ text?: string }>();
  const [sharedLink] = useState(() => parseModelLink(shared));
  // The link field's own text: read when saving, so a change event that has
  // not arrived yet can't save an older link.
  const linkText = useNativeState(sharedLink?.url ?? shared);
  const [link, setLink] = useState<ModelLink | null>(sharedLink);
  /** False while the link field is empty, so Save model waits for a link. */
  const [hasText, setHasText] = useState(Boolean(sharedLink?.url ?? shared));
  // The name field's own text, so a suggested name can fill it in.
  const nameText = useNativeState(sharedLink?.suggestedName ?? "");
  /** Set once the customer types a name, so link edits stop replacing it. */
  const [isNameEdited, setIsNameEdited] = useState(false);
  const [error, setError] = useState<string | undefined>(() =>
    shared && !sharedLink
      ? "Use a link to a model on Printables, MakerWorld or Thingiverse."
      : undefined,
  );
  const [nameError, setNameError] = useState<string>();
  const nameRef = useRef<TextInputRef>(null);
  // A link already in Saved can't be saved again; offer to open it instead.
  const isSaved = link ? saved.has(link.id) : false;
  // accessibilityLiveRegion reads these out on Android only.
  const message = error ?? nameError ?? (isSaved ? "Already in Saved." : null);
  useEffect(() => {
    if (Platform.OS === "ios" && message) {
      AccessibilityInfo.announceForAccessibility(message);
    }
  }, [message]);
  const [
    accent,
    fieldForeground,
    fieldPlaceholder,
    pasteBackground,
    pasteForeground,
  ] = useThemeColor([
    "accent",
    "field-foreground",
    "field-placeholder",
    "default",
    "default-foreground",
  ]);

  const changeLink = (value: string) => {
    const next = parseModelLink(value);
    setHasText(value.trim().length > 0);
    setError(undefined);
    // Fill in the name from the link until the customer types their own,
    // and start over for a different model.
    if (next && (!isNameEdited || next.id !== link?.id)) {
      nameText.set(next.suggestedName);
      setIsNameEdited(false);
      setNameError(undefined);
    }
    setLink(next);
  };

  // Fills the link field as if the customer had pasted into it.
  const paste = (text: string) => {
    const value = text.trim();
    if (!value) return;
    linkText.set(value);
    changeLink(value);
  };

  // Android reads the clipboard without asking. iOS uses the system Paste
  // button instead, which pastes without the "Allow Paste" prompt.
  const pasteFromClipboard = () => Clipboard.getStringAsync().then(paste);

  const save = () => {
    // Read the fields themselves: a change event may not have arrived yet.
    const current = linkText.get();
    const link = parseModelLink(current);
    if (!current.trim()) {
      setError("Paste a link to a model.");
      return;
    }
    if (!link) {
      setError(
        "Use a link to a model on Printables, MakerWorld or Thingiverse.",
      );
      return;
    }
    if (saved.has(link.id)) {
      setError("It's already in Saved.");
      return;
    }
    // Trimmed here, not with maxLength: Expo UI's maxLength drops the change
    // event for the last allowed character.
    const modelName = nameText.get().trim().slice(0, MAX_NAME).trim();
    if (!modelName) {
      setNameError("Give it a name.");
      return;
    }
    const model = linkedModel(link, modelName);
    saved.add(model);
    openModel(model.id);
  };

  const openModel = (modelId: string) =>
    router.replace({ pathname: "/shared", params: { modelId } });

  // With a model link, Next moves on to its name; only the name field and the
  // Save model button save.
  const submitLink = () => {
    if (!link) save();
    else if (!isSaved) nameRef.current?.focus();
  };

  return (
    <View className="flex-1 bg-background">
      <CloseToolbar />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        className="bg-background"
        contentContainerClassName="p-4 gap-4"
      >
        <View className="gap-2">
          <Typography type="body-sm" weight="medium" color="muted">
            Link
          </Typography>
          <Host
            matchContents={{ vertical: true }}
            seedColor={accent}
            style={{ width: "100%" }}
          >
            <TextInput
              autoFocus
              keyboardType="url"
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType={link && !isSaved ? "next" : "done"}
              placeholder="https://www.printables.com/model/…"
              accessibilityLabel="Link to a model"
              value={linkText}
              onChangeText={changeLink}
              onSubmitEditing={submitLink}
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
          {error ? (
            <Typography.Paragraph
              type="body-sm"
              className="text-danger"
              accessibilityLiveRegion="polite"
            >
              {error}
            </Typography.Paragraph>
          ) : (
            <Typography type="body-sm" color="muted">
              From Printables, MakerWorld or Thingiverse.
            </Typography>
          )}
          {Platform.OS === "ios" && Clipboard.isPasteButtonAvailable ? (
            <Clipboard.ClipboardPasteButton
              acceptedContentTypes={["plain-text", "url"]}
              backgroundColor={pasteBackground}
              foregroundColor={pasteForeground}
              onPress={(data) => {
                if (data.type === "text") paste(data.text);
              }}
              style={{ width: 104, height: 44, alignSelf: "flex-start" }}
            />
          ) : (
            <Host
              matchContents
              seedColor={accent}
              style={{ alignSelf: "flex-start" }}
            >
              <Button variant="outlined" onPress={pasteFromClipboard}>
                <Text>Paste</Text>
              </Button>
            </Host>
          )}
        </View>

        {link && isSaved ? (
          <Typography
            type="body-sm"
            color="muted"
            accessibilityLiveRegion="polite"
          >
            Already in Saved.
          </Typography>
        ) : link ? (
          <View className="gap-2">
            <Typography type="body-sm" weight="medium" color="muted">
              Name · From {link.site}
            </Typography>
            <Host
              matchContents={{ vertical: true }}
              seedColor={accent}
              style={{ width: "100%" }}
            >
              <TextInput
                ref={nameRef}
                value={nameText}
                autoCapitalize="sentences"
                // Model names are often made-up words ("Benchy").
                autoCorrect={false}
                returnKeyType="done"
                placeholder="Name this model"
                accessibilityLabel={`Model name, from ${link.site}`}
                onChangeText={() => {
                  setIsNameEdited(true);
                  setNameError(undefined);
                }}
                onSubmitEditing={save}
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
            {nameError ? (
              <Typography.Paragraph
                type="body-sm"
                className="text-danger"
                accessibilityLiveRegion="polite"
              >
                {nameError}
              </Typography.Paragraph>
            ) : null}
          </View>
        ) : null}

        <Host
          matchContents={{ vertical: true }}
          seedColor={accent}
          style={{ width: "100%" }}
        >
          <Button
            variant="filled"
            disabled={!hasText}
            onPress={link && isSaved ? () => openModel(link.id) : save}
            modifiers={Platform.OS === "ios" ? [controlSize("large")] : []}
          >
            <Text
              style={{ width: "100%" }}
              modifiers={
                Platform.OS === "ios" ? [frame({ maxWidth: Infinity })] : []
              }
            >
              {link && isSaved ? "Open model" : "Save model"}
            </Text>
          </Button>
        </Host>
      </ScrollView>
    </View>
  );
}
