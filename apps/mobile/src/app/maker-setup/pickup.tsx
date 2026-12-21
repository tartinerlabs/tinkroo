import {
  FieldGroup,
  ListItem,
  Picker,
  Text,
  TextInput,
  useNativeState,
} from "@expo/ui";
import { scrollContentBackground } from "@expo/ui/swift-ui/modifiers";
import { useFieldStyle } from "@mobile/components/field-style";
import { Host } from "@mobile/components/host";
import {
  type MakerSetup,
  notSaved,
  SaveToolbar,
  SetupFallback,
  STEP_COPY,
  saveFailed,
  useAfterSave,
  useMakerSetup,
} from "@mobile/components/maker-setup";
import { useTRPC } from "@mobile/lib/trpc";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useThemeColor } from "heroui-native";
import { useState, useTransition } from "react";
import { Platform } from "react-native";

const CODE_LENGTH = 6;

export default function PickupStepScreen() {
  const setup = useMakerSetup();
  if (!setup.data) return <SetupFallback setup={setup} />;
  return <PickupForm setup={setup.data} />;
}

function PickupForm({ setup }: { setup: MakerSetup }) {
  const fieldStyle = useFieldStyle();
  const trpc = useTRPC();
  const afterSave = useAfterSave();
  const background = useThemeColor("background");
  const [accent, link, fieldForeground, fieldPlaceholder] = useThemeColor([
    "accent",
    "link",
    "field-foreground",
    "field-placeholder",
  ]);
  const { postalCode, savedPostalCode } = setup.profile;
  const [code, setCode] = useState(postalCode);
  const fieldText = useNativeState(postalCode);
  // Only asked for when we can't tell the area from the postal code.
  const [askArea, setAskArea] = useState(false);
  const [pickArea, setPickArea] = useState("");
  const [isPending, startTransition] = useTransition();
  const { mutateAsync: savePickup } = useMutation(
    trpc.maker.savePickup.mutationOptions(),
  );

  const isComplete = code.length === CODE_LENGTH;
  const lookup = useQuery({
    ...trpc.areaForPostalCode.queryOptions({ postalCode: code }),
    enabled: isComplete,
  });
  const shownArea =
    code === postalCode && setup.state.pickup
      ? setup.profile.area
      : isComplete
        ? (lookup.data ?? "")
        : "";

  const changeCode = (text: string) => {
    const digits = text.replace(/\D/g, "").slice(0, CODE_LENGTH);
    if (digits !== text) fieldText.set(digits);
    setCode(digits);
    setAskArea(false);
    setPickArea("");
  };

  const save = () =>
    startTransition(async () => {
      try {
        const result = await savePickup({
          postalCode: code,
          area: askArea && pickArea ? pickArea : undefined,
        });
        if (!result.ok) {
          // A valid code we can't place: let the Maker choose the area.
          if (code.length === CODE_LENGTH) setAskArea(true);
          notSaved(result.error);
          return;
        }
        await afterSave("pickup");
      } catch (error) {
        saveFailed(error);
      }
    });

  return (
    <>
      <SaveToolbar onPress={save} disabled={isPending} />
      <Host seedColor={accent} style={{ flex: 1 }}>
        <FieldGroup
          style={{ backgroundColor: background }}
          modifiers={
            Platform.OS === "ios"
              ? [scrollContentBackground("hidden")]
              : undefined
          }
        >
          <FieldGroup.Section title="Pickup postal code">
            <TextInput
              value={fieldText}
              onChangeText={changeCode}
              keyboardType="number-pad"
              autoComplete="postal-code"
              placeholder="520123"
              accessibilityLabel="Pickup postal code"
              placeholderTextColor={fieldPlaceholder}
              selectionColor={accent}
              cursorColor={accent}
              style={fieldStyle}
              textStyle={{ color: fieldForeground }}
            />
            {savedPostalCode && code !== savedPostalCode ? (
              <ListItem
                onPress={() => {
                  fieldText.set(savedPostalCode);
                  changeCode(savedPostalCode);
                }}
              >
                <Text textStyle={{ color: link }}>
                  {`Use ${savedPostalCode} (your saved postal code)`}
                </Text>
              </ListItem>
            ) : null}
            <FieldGroup.SectionFooter>
              <Text>
                {shownArea
                  ? `6 digits. Area shown to customers: ${shownArea}.`
                  : "6 digits. We set the area customers see from your postal code."}
              </Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>

          {askArea ? (
            <FieldGroup.Section title="Area">
              <Picker
                selectedValue={pickArea}
                onValueChange={(value: string) => setPickArea(value)}
                accessibilityLabel="Area"
              >
                {pickArea === "" ? (
                  <Picker.Item label="Choose an area" value="" />
                ) : null}
                {setup.options.areas.map((a) => (
                  <Picker.Item key={a} label={a} value={a} />
                ))}
              </Picker>
              <FieldGroup.SectionFooter>
                <Text>Shown to customers choosing a Maker.</Text>
              </FieldGroup.SectionFooter>
            </FieldGroup.Section>
          ) : null}

          <FieldGroup.Section title="Who sees what">
            <ListItem>
              {`Before you accept: your area${shownArea ? ` (${shownArea})` : ""} and rough distance.`}
            </ListItem>
            <ListItem>
              After you accept: that customer also gets your pickup postal code.
            </ListItem>
            <ListItem>
              Never shown: your street, block or unit. Agree the exact meeting
              spot in chat.
            </ListItem>
            <FieldGroup.SectionFooter>
              <Text>{STEP_COPY.pickup.active}</Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>
        </FieldGroup>
      </Host>
    </>
  );
}
