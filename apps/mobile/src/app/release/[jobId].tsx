import {
  FieldGroup,
  Host,
  Picker,
  Text,
  TextInput,
  useNativeState,
} from "@expo/ui";
import { SetupFallback, saveFailed } from "@mobile/components/maker-setup";
import { useTRPC } from "@mobile/lib/trpc";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Job } from "@web/lib/data/types";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useThemeColor, useToast } from "heroui-native";
import { useState, useTransition } from "react";
import { Alert, View } from "react-native";

const REASONS = [
  "Printer problem",
  "Ran out of a material or colour",
  "A model won't print well",
  "Can't make the pickup time",
  "Something else",
];

/** "Can't finish this order?": give the whole order back, with a reason. */
export default function ReleaseScreen() {
  const { jobId } = useLocalSearchParams<{ jobId: string }>();
  const trpc = useTRPC();
  const link = useThemeColor("link");
  const query = useQuery(trpc.maker.job.queryOptions({ id: jobId }));

  return (
    <View className="flex-1 bg-background">
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.Button tintColor={link} onPress={() => router.back()}>
          Cancel
        </Stack.Toolbar.Button>
      </Stack.Toolbar>
      {query.data ? (
        <ReleaseForm job={query.data.job} />
      ) : (
        <SetupFallback setup={query} />
      )}
    </View>
  );
}

function ReleaseForm({ job }: { job: Job }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [accent, fieldForeground, fieldPlaceholder] = useThemeColor([
    "accent",
    "field-foreground",
    "field-placeholder",
  ]);
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const detailsText = useNativeState("");
  const [isPending, startTransition] = useTransition();
  const { mutateAsync: release } = useMutation(
    trpc.maker.releaseJob.mutationOptions(),
  );
  const { firstName } = job.customer;

  // The customer reads this: their own words when given, else the category
  const message = details.trim() || reason;
  const needsDetails = reason === "Something else" && !details.trim();

  const confirm = () =>
    Alert.alert(
      "Release the whole order?",
      `${firstName} sees your reason, "${message}", and chooses another Maker. You won't be asked for this order again, and the chat turns read-only.`,
      [
        { text: "Keep order", style: "cancel" },
        {
          text: "Release",
          style: "destructive",
          onPress: () =>
            startTransition(async () => {
              try {
                const result = await release({ id: job.id, reason: message });
                if (!result.ok) {
                  Alert.alert("Not released", result.error);
                  return;
                }
                await Promise.all(
                  [
                    trpc.maker.job.queryKey({ id: job.id }),
                    trpc.maker.jobs.queryKey(),
                    trpc.maker.counts.queryKey(),
                  ].map((queryKey) =>
                    queryClient.invalidateQueries({ queryKey }),
                  ),
                );
                router.back();
                toast.show({
                  label: `Released. ${firstName} is choosing another Maker.`,
                });
              } catch (error) {
                saveFailed(error, "Not released");
              }
            }),
        },
      ],
    );

  return (
    <>
      <Stack.Screen options={{ title: "Release order" }} />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          disabled={!reason || needsDetails || isPending}
          onPress={confirm}
        >
          Release
        </Stack.Toolbar.Button>
      </Stack.Toolbar>
      <Host seedColor={accent} style={{ flex: 1 }}>
        <FieldGroup>
          <FieldGroup.Section title="Reason">
            <Picker
              selectedValue={reason}
              onValueChange={(value: string) => setReason(value)}
              accessibilityLabel="Reason"
            >
              {reason === "" ? (
                <Picker.Item label="Choose a reason" value="" />
              ) : null}
              {REASONS.map((r) => (
                <Picker.Item key={r} label={r} value={r} />
              ))}
            </Picker>
          </FieldGroup.Section>
          <FieldGroup.Section
            title={`Details for ${firstName} (${reason === "Something else" ? "required" : "optional"})`}
          >
            <TextInput
              value={detailsText}
              onChangeText={setDetails}
              multiline
              maxLength={300}
              placeholder="What happened"
              accessibilityLabel={`Details for ${firstName}`}
              placeholderTextColor={fieldPlaceholder}
              selectionColor={accent}
              cursorColor={accent}
              style={{ width: "100%" }}
              textStyle={{ color: fieldForeground }}
            />
            <FieldGroup.SectionFooter>
              <Text>
                {`Releasing returns the whole order${job.models > 1 ? `, all ${job.models} models,` : ""} to ${firstName} to choose another Maker. You can't release part of it.`}
              </Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>
        </FieldGroup>
      </Host>
    </>
  );
}
