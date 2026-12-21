import { TextInput, useNativeState } from "@expo/ui";
import { textFieldStyle } from "@expo/ui/swift-ui/modifiers";
import { useFieldStyle } from "@mobile/components/field-style";
import { ActionToolbar, CloseToolbar } from "@mobile/components/header-actions";
import { Host } from "@mobile/components/host";
import { useSaved } from "@mobile/data/store";
import { router, useLocalSearchParams } from "expo-router";
import { useThemeColor } from "heroui-native";
import { useState } from "react";
import { Platform, ScrollView, View } from "react-native";

// Android's rename form: iOS renames in an Alert.prompt, which Android lacks.
export default function RenameModelScreen() {
  const { modelId } = useLocalSearchParams<{ modelId: string }>();
  const saved = useSaved();
  const fieldStyle = useFieldStyle();
  const [accent, fieldForeground, fieldPlaceholder] = useThemeColor([
    "accent",
    "field-foreground",
    "field-placeholder",
  ]);
  const name = saved.get(modelId)?.name ?? "";
  const nameText = useNativeState(name);
  /** False while the field is blank, so Save waits for a name. */
  const [hasText, setHasText] = useState(name.trim().length > 0);

  const save = () => {
    if (!nameText.get().trim()) return;
    saved.rename(modelId, nameText.get());
    router.back();
  };

  return (
    <View className="flex-1 bg-background">
      <CloseToolbar />
      <ActionToolbar label="Save" disabled={!hasText} onPress={save} />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        className="bg-background"
        contentContainerClassName="p-4"
      >
        <Host
          matchContents={{ vertical: true }}
          seedColor={accent}
          style={{ width: "100%" }}
        >
          <TextInput
            autoFocus
            value={nameText}
            autoCapitalize="sentences"
            // Model names are often made-up words ("Benchy").
            autoCorrect={false}
            returnKeyType="done"
            placeholder="Name this model"
            accessibilityLabel="Model name"
            onChangeText={(text) => setHasText(text.trim().length > 0)}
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
      </ScrollView>
    </View>
  );
}
