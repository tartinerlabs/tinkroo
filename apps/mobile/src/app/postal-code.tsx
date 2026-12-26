import { Button, Text, TextInput, useNativeState } from "@expo/ui";
import {
  controlSize,
  frame,
  monospacedDigit,
  textFieldStyle,
} from "@expo/ui/swift-ui/modifiers";
import { useFieldStyle } from "@mobile/components/field-style";
import { CloseToolbar } from "@mobile/components/header-actions";
import { Host } from "@mobile/components/host";
import { SetupFallback } from "@mobile/components/maker-setup";
import { useProfile } from "@mobile/data/profile";
import { useTRPC } from "@mobile/lib/trpc";
import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import {
  Chip,
  ListGroup,
  Separator,
  Typography,
  useThemeColor,
} from "heroui-native";
import { Fragment, useEffect, useState } from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Platform,
  ScrollView,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const CODE_LENGTH = 6;

type Profile = ReturnType<typeof useProfile>["profile"];

export default function PostalCodeScreen() {
  const { next } = useLocalSearchParams<{ next?: string }>();
  const { profile, isLoaded, isError, isFetching, refetch, setPostalCode } =
    useProfile();

  const header = <CloseToolbar />;

  // Wait for the saved code so the form can start with it.
  if (!isLoaded) {
    return (
      <>
        {header}
        <SetupFallback
          title="Couldn’t load your postal code"
          setup={{ isPending: !isError, isFetching, refetch }}
        />
      </>
    );
  }

  return (
    <View className="flex-1 bg-background">
      {header}
      <PostalCodeForm
        profile={profile}
        next={next}
        setPostalCode={setPostalCode}
      />
    </View>
  );
}

function PostalCodeForm({
  profile,
  next,
  setPostalCode,
}: {
  profile: Profile;
  next?: string;
  setPostalCode: ReturnType<typeof useProfile>["setPostalCode"];
}) {
  const fieldStyle = useFieldStyle();
  const trpc = useTRPC();
  const insets = useSafeAreaInsets();
  const [accent, foreground, fieldForeground, fieldPlaceholder] = useThemeColor(
    ["accent", "default-foreground", "field-foreground", "field-placeholder"],
  );

  const [code, setCode] = useState(profile?.postalCode ?? "");
  // The field's own text, trimmed to 6 digits as the customer types. Expo UI's
  // maxLength drops the change event for the last allowed character, so the
  // limit is applied here instead.
  const fieldText = useNativeState(profile?.postalCode ?? "");
  /** Set when the customer submits before typing all 6 digits. */
  const [isIncomplete, setIsIncomplete] = useState(false);
  const isComplete = code.length === CODE_LENGTH;

  const lookup = useQuery({
    ...trpc.areaForPostalCode.queryOptions({ postalCode: code }),
    enabled: isComplete,
  });
  const area = isComplete ? lookup.data : undefined;

  const error = isIncomplete
    ? "Enter all 6 digits of your postal code."
    : !isComplete
      ? undefined
      : lookup.isError
        ? "We couldn’t check this postal code. Check your connection and try again."
        : lookup.data === null
          ? `We can’t find ${code} in Singapore. Check the number and try again.`
          : undefined;
  // accessibilityLiveRegion reads the error out on Android only.
  useEffect(() => {
    if (Platform.OS === "ios" && error) {
      AccessibilityInfo.announceForAccessibility(error);
    }
  }, [error]);

  const checkComplete = () => {
    if (code.length > 0 && !isComplete) setIsIncomplete(true);
  };

  const save = () => {
    if (!area) return;
    setPostalCode(code, area);
    // Close this root modal first, then open choose makers inside the Cart
    // sheet's stack. The router queue resolves the push after the modal
    // closes, so Cart stays underneath.
    router.back();
    if (next === "choose") router.push("/cart/choose-owners");
  };

  const rows: { key: string; symbol: SymbolViewProps["name"]; text: string }[] =
    [
      {
        key: "area",
        symbol: { ios: "mappin", android: "location_on" },
        text: area
          ? `Makers you pick see your area (${area}) and distance.`
          : "Makers you pick see your area and distance.",
      },
      {
        key: "name",
        symbol: { ios: "person", android: "person" },
        text: "The Maker who accepts also sees your first name.",
      },
      {
        key: "street",
        symbol: { ios: "lock", android: "lock" },
        text: "Nobody sees your street or unit.",
      },
    ];

  return (
    <>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        className="bg-background"
        contentContainerClassName="p-4 gap-6"
      >
        <View className="gap-2">
          <Typography.Heading type="h3" accessibilityRole="header">
            Where will you collect?
          </Typography.Heading>
          <Typography.Paragraph color="muted">
            Makers are people near you with a 3D printer. We sort them by how
            far they are from you. Prints are self-collect.
          </Typography.Paragraph>
        </View>

        <View className="gap-2">
          <Typography type="body-sm" color="muted">
            Postal code
          </Typography>
          <View className="flex-row items-center gap-2">
            <Host
              matchContents={{ vertical: true }}
              seedColor={accent}
              style={{ flex: 1 }}
            >
              <TextInput
                value={fieldText}
                onChangeText={(text) => {
                  const digits = text.replace(/\D/g, "").slice(0, CODE_LENGTH);
                  if (digits !== text) fieldText.set(digits);
                  setCode(digits);
                  setIsIncomplete(false);
                }}
                onSubmitEditing={checkComplete}
                onBlur={checkComplete}
                autoFocus={!profile}
                keyboardType="number-pad"
                autoComplete="postal-code"
                placeholder="520123"
                accessibilityLabel="Postal code"
                placeholderTextColor={fieldPlaceholder}
                selectionColor={accent}
                cursorColor={accent}
                style={fieldStyle}
                textStyle={{
                  color: fieldForeground,
                  fontSize: 22,
                  fontWeight: "600",
                }}
                modifiers={
                  Platform.OS === "ios"
                    ? [textFieldStyle("roundedBorder"), monospacedDigit()]
                    : []
                }
              />
            </Host>
            {isComplete && lookup.isFetching ? (
              <ActivityIndicator accessibilityLabel="Finding your area" />
            ) : area ? (
              <Chip
                size="sm"
                variant="secondary"
                color="default"
                accessibilityLabel={`Area found: ${area}`}
              >
                <SymbolView
                  name={{ ios: "checkmark", android: "check" }}
                  size={12}
                  weight="bold"
                  tintColor={foreground}
                  accessible={false}
                />
                <Chip.Label>{area}</Chip.Label>
              </Chip>
            ) : null}
          </View>
          {error ? (
            <Typography
              type="body-sm"
              className="text-danger"
              accessibilityLiveRegion="polite"
              accessibilityRole="alert"
            >
              {error}
            </Typography>
          ) : null}
        </View>

        <View className="gap-2">
          <Typography
            type="body-sm"
            color="muted"
            accessibilityRole="header"
            className="px-4"
          >
            Who sees what
          </Typography>
          <ListGroup>
            {rows.map((row, index) => (
              <Fragment key={row.key}>
                {index > 0 ? <Separator className="mx-4" /> : null}
                <ListGroup.Item>
                  <ListGroup.ItemPrefix>
                    <SymbolView
                      name={row.symbol}
                      size={18}
                      tintColor={foreground}
                      accessible={false}
                    />
                  </ListGroup.ItemPrefix>
                  <ListGroup.ItemContent>
                    <ListGroup.ItemTitle>{row.text}</ListGroup.ItemTitle>
                  </ListGroup.ItemContent>
                </ListGroup.Item>
              </Fragment>
            ))}
          </ListGroup>
        </View>

        <Typography type="body-sm" color="muted">
          Saved to your profile. Change it any time in Settings.
        </Typography>
      </ScrollView>

      <View
        className="bg-background px-4 pt-4"
        style={{ paddingBottom: insets.bottom + 16 }}
      >
        <Host
          matchContents={{ vertical: true }}
          seedColor={accent}
          style={{ width: "100%" }}
        >
          <Button
            variant="filled"
            disabled={!area}
            onPress={save}
            modifiers={Platform.OS === "ios" ? [controlSize("large")] : []}
          >
            <Text
              style={{ width: "100%" }}
              modifiers={
                Platform.OS === "ios" ? [frame({ maxWidth: Infinity })] : []
              }
            >
              {next === "choose" ? "Show Makers near me" : "Save"}
            </Text>
          </Button>
        </Host>
      </View>
    </>
  );
}
