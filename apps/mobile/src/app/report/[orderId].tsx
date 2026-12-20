import { Button, Host, Text } from "@expo/ui";
import { controlSize, frame } from "@expo/ui/swift-ui/modifiers";
import { useOrders } from "@mobile/data/store";
import type { ReportReason } from "@mobile/data/types";
import { router, Stack, useLocalSearchParams } from "expo-router";
import {
  Label,
  Radio,
  RadioGroup,
  Separator,
  Surface,
  TextArea,
  TextField,
  Typography,
  useThemeColor,
  useToast,
} from "heroui-native";
import { Fragment, useState, useTransition } from "react";
import { Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const DETAILS_MAX = 1000;

const large = Platform.OS === "ios" ? [controlSize("large")] : [];
const fullWidth = Platform.OS === "ios" ? [frame({ maxWidth: Infinity })] : [];

const reasons: { id: ReportReason; label: string }[] = [
  { id: "wrong_print", label: "Print doesn’t match what I ordered" },
  { id: "broken_or_missing", label: "Broken or missing pieces" },
  { id: "no_show", label: "Maker didn’t turn up" },
  { id: "other", label: "Something else" },
];

/** Reports a problem with a paid order. The maker isn't paid while it's open. */
export default function ReportScreen() {
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const { orders, report } = useOrders();
  const { toast } = useToast();
  const insets = useSafeAreaInsets();
  const [accent, link] = useThemeColor(["accent", "link"]);
  const [reason, setReason] = useState<ReportReason>();
  const [details, setDetails] = useState("");
  const [isPending, startTransition] = useTransition();
  const order = orders.find((o) => o.id === orderId);
  const ownerFirstName = order?.owner?.name.replace(/\s+\S\.$/, "") ?? "";
  // "Something else" needs a few words to act on.
  const canSend = !!reason && (reason !== "other" || details.trim().length > 0);

  const send = () =>
    startTransition(async () => {
      if (!order || !reason) return;
      try {
        await report(order.id, reason, details);
        router.back();
        toast.show({ label: "Report sent. We’ll reply within 1 working day." });
      } catch (error) {
        toast.show({
          label:
            error instanceof Error && error.message
              ? error.message
              : "Couldn’t send your report. Try again.",
        });
      }
    });

  return (
    <View className="flex-1 bg-background">
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.Button tintColor={link} onPress={() => router.back()}>
          Cancel
        </Stack.Toolbar.Button>
      </Stack.Toolbar>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        className="flex-1"
        contentContainerClassName="w-full max-w-2xl self-center p-4 gap-6"
      >
        <View className="gap-1">
          <Typography
            type="body-xs"
            color="muted"
            accessibilityRole="header"
            className="px-4"
          >
            What went wrong?
          </Typography>
          <Surface className="py-1">
            <RadioGroup
              value={reason}
              onValueChange={(value) => setReason(value as ReportReason)}
            >
              {reasons.map((r, index) => (
                <Fragment key={r.id}>
                  {index > 0 ? <Separator /> : null}
                  <RadioGroup.Item value={r.id} className="py-2">
                    <Radio />
                    <Label className="flex-1">{r.label}</Label>
                  </RadioGroup.Item>
                </Fragment>
              ))}
            </RadioGroup>
          </Surface>
        </View>

        <TextField>
          <Label>Tell us more{reason === "other" ? "" : " (optional)"}</Label>
          <TextArea
            value={details}
            onChangeText={setDetails}
            maxLength={DETAILS_MAX}
            placeholder="What happened, and which pieces?"
          />
        </TextField>
      </ScrollView>

      <View
        className="gap-4 border-t border-border bg-background px-4 pt-4"
        style={{ paddingBottom: insets.bottom + 16 }}
      >
        <Typography type="body-sm" color="muted" align="center">
          We reply within 1 working day. {ownerFirstName} isn’t paid while this
          is open.
        </Typography>
        <Host
          matchContents={{ vertical: true }}
          seedColor={accent}
          style={{ width: "100%" }}
        >
          <Button
            variant="filled"
            disabled={!canSend || isPending}
            onPress={send}
            modifiers={large}
          >
            <Text style={{ width: "100%" }} modifiers={fullWidth}>
              {isPending ? "Sending…" : "Send report"}
            </Text>
          </Button>
        </Host>
      </View>
    </View>
  );
}
