import {
  FieldGroup,
  ListItem,
  Text,
  TextInput,
  useNativeState,
} from "@expo/ui";
import { scrollContentBackground } from "@expo/ui/swift-ui/modifiers";
import { useFieldStyle } from "@mobile/components/field-style";
import { Host, rowView } from "@mobile/components/host";
import {
  type MakerSetup,
  notSaved,
  SaveToolbar,
  SetupFallback,
  STEP_COPY,
  saveFailed,
  toNumber,
  useAfterSave,
  useMakerSetup,
} from "@mobile/components/maker-setup";
import { useTRPC } from "@mobile/lib/trpc";
import { useMutation } from "@tanstack/react-query";
import { SymbolView } from "expo-symbols";
import { useThemeColor } from "heroui-native";
import { useState, useTransition } from "react";
import { Platform } from "react-native";

type Kind = "individual" | "business";

const KINDS: { value: Kind; label: string }[] = [
  { value: "individual", label: "An individual" },
  { value: "business", label: "A registered business" },
];

export default function ProfileStepScreen() {
  const setup = useMakerSetup();
  if (!setup.data) return <SetupFallback setup={setup} />;
  return <ProfileForm setup={setup.data} />;
}

function ProfileForm({ setup }: { setup: MakerSetup }) {
  const fieldStyle = useFieldStyle();
  const trpc = useTRPC();
  const afterSave = useAfterSave();
  const background = useThemeColor("background");
  const [accent, fieldForeground, fieldPlaceholder] = useThemeColor([
    "accent",
    "field-foreground",
    "field-placeholder",
  ]);
  const saved = setup.profile.profile;
  const displayName = useNativeState(saved?.displayName ?? "");
  const years = useNativeState(
    saved?.yearsExperience === undefined ? "" : String(saved.yearsExperience),
  );
  const hours = useNativeState(saved?.hours ?? "");
  const uen = useNativeState(saved?.uen ?? "");
  const phone = useNativeState(saved?.phone ?? "");
  const [kind, setKind] = useState<Kind | undefined>(saved?.kind);
  const [isPending, startTransition] = useTransition();
  const { mutateAsync: saveProfile } = useMutation(
    trpc.maker.saveProfile.mutationOptions(),
  );

  const field = {
    placeholderTextColor: fieldPlaceholder,
    selectionColor: accent,
    cursorColor: accent,
    style: fieldStyle,
    textStyle: { color: fieldForeground },
  } as const;

  const save = () => {
    if (!kind) {
      notSaved("Choose whether you're an individual or a registered business.");
      return;
    }
    const yearsText = years.get().trim();
    const yearsExperience = toNumber(yearsText);
    if (yearsText && yearsExperience === undefined) {
      notSaved(
        "Enter your years of experience as a whole number from 0 to 60.",
      );
      return;
    }
    startTransition(async () => {
      try {
        const result = await saveProfile({
          displayName: displayName.get(),
          kind,
          uen: kind === "business" ? uen.get() : undefined,
          yearsExperience,
          hours: hours.get(),
          phone: phone.get(),
        });
        if (!result.ok) {
          notSaved(result.error);
          return;
        }
        await afterSave("profile");
      } catch (error) {
        saveFailed(error);
      }
    });
  };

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
          <FieldGroup.Section>
            <FieldGroup.SectionFooter>
              <Text>{STEP_COPY.profile.active}</Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>

          <FieldGroup.Section title="Your name or company name">
            <TextInput
              {...field}
              value={displayName}
              maxLength={60}
              autoCapitalize="words"
              placeholder="Jun Hao Prints"
              accessibilityLabel="Your name or company name"
            />
            <FieldGroup.SectionFooter>
              <Text>The name customers see when they pick you.</Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>

          <FieldGroup.Section title="Years of 3D printing (optional)">
            <TextInput
              {...field}
              value={years}
              keyboardType="number-pad"
              maxLength={2}
              placeholder="0"
              accessibilityLabel="Years of 3D printing"
            />
          </FieldGroup.Section>

          <FieldGroup.Section title="Opening hours (recommended)">
            <TextInput
              {...field}
              value={hours}
              maxLength={120}
              placeholder="Weekdays 7-10 pm, weekends 10 am-6 pm"
              accessibilityLabel="Opening hours"
            />
            <FieldGroup.SectionFooter>
              <Text>When you reply to messages and customers can collect.</Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>

          <FieldGroup.Section title="You print as">
            {KINDS.map((k) => (
              <ListItem
                key={k.value}
                onPress={() => setKind(k.value)}
                trailing={rowView(
                  kind === k.value ? (
                    <SymbolView
                      name={{ ios: "checkmark", android: "check" }}
                      size={16}
                      weight="semibold"
                      tintColor={accent}
                      accessibilityLabel="Selected"
                    />
                  ) : undefined,
                )}
              >
                {k.label}
              </ListItem>
            ))}
            <FieldGroup.SectionFooter>
              <Text>Only Tinkroo sees this.</Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>

          {kind === "business" ? (
            <FieldGroup.Section title="Business registration number (UEN)">
              <TextInput
                {...field}
                value={uen}
                maxLength={12}
                autoCapitalize="characters"
                autoCorrect={false}
                placeholder="201912345K"
                accessibilityLabel="Business registration number (UEN)"
              />
              <FieldGroup.SectionFooter>
                <Text>The 9 or 10 letters and numbers from ACRA.</Text>
              </FieldGroup.SectionFooter>
            </FieldGroup.Section>
          ) : null}

          <FieldGroup.Section title="Phone number (optional)">
            <TextInput
              {...field}
              value={phone}
              maxLength={20}
              keyboardType="phone-pad"
              autoComplete="tel"
              placeholder="9123 4567"
              accessibilityLabel="Phone number"
            />
            <FieldGroup.SectionFooter>
              <Text>
                Only Tinkroo sees this, in case we need to reach you about an
                order. Country: Singapore. You set your pickup area separately.
              </Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>
        </FieldGroup>
      </Host>
    </>
  );
}
