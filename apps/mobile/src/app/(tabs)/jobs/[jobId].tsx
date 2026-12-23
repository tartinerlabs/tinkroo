import {
  Button,
  Checkbox,
  FieldGroup,
  ListItem,
  Picker,
  RNHostView,
  Text,
  TextInput,
  useNativeState,
} from "@expo/ui";
import { controlSize, frame } from "@expo/ui/swift-ui/modifiers";
import { useFieldStyle } from "@mobile/components/field-style";
import { Host } from "@mobile/components/host";
import { SetupFallback, saveFailed } from "@mobile/components/maker-setup";
import {
  dateTime,
  dayLabel,
  dimensions,
  duration,
  jobStatusLabel,
  km,
  materialName,
  plural,
  sgd,
  youGet,
} from "@mobile/data/jobs";
import { useTRPC } from "@mobile/lib/trpc";
import { useToast } from "@mobile/lib/use-toast";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import brand from "@tinkroo/brand";
import type { Job, JobFile } from "@web/lib/data/types";
import { formatBytes } from "@web/lib/format";
import { Directory, File, Paths } from "expo-file-system";
import { router, Stack, useLocalSearchParams } from "expo-router";
import * as Sharing from "expo-sharing";
import { openBrowserAsync } from "expo-web-browser";
import { Typography, useThemeColor } from "heroui-native";
import { Timeline } from "heroui-native-pro";
import { useEffect, useState, useTransition } from "react";
import { Alert, Keyboard, Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** One accepted order, from the Maker's side, as the web's job page. */
export default function JobScreen() {
  const { jobId } = useLocalSearchParams<{ jobId: string }>();
  const trpc = useTRPC();
  const query = useQuery(trpc.maker.job.queryOptions({ id: jobId }));

  if (!query.data) {
    if (query.isSuccess)
      return (
        <View className="flex-1 bg-background">
          <Host style={{ flex: 1 }}>
            <FieldGroup>
              <FieldGroup.Section>
                <ListItem supportingText="It may have been another Maker's.">
                  Job not found
                </ListItem>
              </FieldGroup.Section>
            </FieldGroup>
          </Host>
        </View>
      );
    return <SetupFallback setup={query} title="Couldn't load this job" />;
  }

  return <JobForm job={query.data.job} windows={query.data.windows} />;
}

function JobForm({ job, windows }: { job: Job; windows: string[] }) {
  const fieldStyle = useFieldStyle();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [accent, danger, link, fieldForeground, fieldPlaceholder] =
    useThemeColor([
      "accent",
      "danger",
      "link",
      "field-foreground",
      "field-placeholder",
    ]);
  const [isPending, startTransition] = useTransition();
  const [pickupWindow, setPickupWindow] = useState("");
  const [code, setCode] = useState("");
  const codeText = useNativeState("");
  // Ticks show at once; the server's list takes over after each save.
  const [printed, setPrinted] = useState<string[] | null>(null);
  const printedIds = printed ?? job.printedLineIds;

  const start = useMutation(trpc.maker.startPrinting.mutationOptions());
  const setLine = useMutation(trpc.maker.setLinePrinted.mutationOptions());
  const markReady = useMutation(trpc.maker.markReady.mutationOptions());
  const changeWindow = useMutation(
    trpc.maker.changePickupWindow.mutationOptions(),
  );
  const handover = useMutation(trpc.maker.confirmHandover.mutationOptions());
  const fileLink = useMutation(trpc.maker.fileLink.mutationOptions());
  // The file downloading, if any.
  const [downloading, setDownloading] = useState<string>();

  // The action bar steps aside while typing the pickup code, so it can't
  // cover the field. The last digit closes the keyboard and brings it back.
  const insets = useSafeAreaInsets();
  const [keyboardShown, setKeyboardShown] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow",
      () => setKeyboardShown(true),
    );
    const hide = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide",
      () => setKeyboardShown(false),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const { customer } = job;
  const ended = job.status === "released" || job.status === "cancelled";
  const inProgress = job.status === "accepted" || job.status === "printing";
  const waitingPickup =
    job.status === "ready" && !job.handedOverAt && !!job.pickupWindow;
  const modelsLeft = job.lines.filter((l) => !printedIds.includes(l.id)).length;
  const chatReadOnly =
    job.chatState === "read_only" || job.chatState === "deleted";
  const linked = job.lines.filter((l) => l.sourceUrl);

  const refresh = () =>
    Promise.all(
      [
        trpc.maker.job.queryKey({ id: job.id }),
        trpc.maker.jobs.queryKey(),
        trpc.maker.counts.queryKey(),
      ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
    );

  /** Runs one change, shows the outcome, then fetches the job again. */
  const run = (
    action: () => Promise<
      { ok: true } | { ok: false; error: string; code: string }
    >,
    done: string,
    /** The alert title; a function picks it from the error code. */
    failed: string | ((code: string) => string),
    onDone?: () => void,
  ) =>
    startTransition(async () => {
      try {
        const result = await action();
        if (result.ok) {
          onDone?.();
          toast.show({ label: done });
        } else
          Alert.alert(
            typeof failed === "string" ? failed : failed(result.code),
            result.error,
          );
        await refresh();
      } catch (error) {
        saveFailed(error);
      }
    });

  const toggleLine = (lineId: string, on: boolean) => {
    const next = [...printedIds.filter((id) => id !== lineId)];
    if (on) next.push(lineId);
    setPrinted(next);
    startTransition(async () => {
      try {
        const result = await setLine.mutateAsync({
          id: job.id,
          lineId,
          printed: on,
        });
        if (!result.ok) Alert.alert("Couldn't update the tick", result.error);
        await refresh();
      } catch (error) {
        saveFailed(error);
      }
      setPrinted(null);
    });
  };

  /** Downloads a model file, then opens the share sheet to save or open it. */
  const download = async (file: JobFile) => {
    setDownloading(file.id);
    try {
      const result = await fileLink.mutateAsync({
        id: job.id,
        fileId: file.id,
      });
      if (!result.ok) {
        toast.show({ label: result.error });
        return;
      }
      // A folder per file keeps its own name without clashing.
      const folder = new Directory(Paths.cache, "model-files", file.id);
      if (folder.exists) folder.delete();
      folder.create({ intermediates: true });
      const saved = await File.downloadFileAsync(
        result.data.url,
        // Never a path: only the last part of the name, whatever the customer sent
        new File(folder, file.name.split(/[\\/]/).pop() || "model"),
      );
      await Sharing.shareAsync(saved.uri, { dialogTitle: file.name });
    } catch {
      toast.show({ label: "Couldn't download the file. Try again." });
    } finally {
      setDownloading(undefined);
    }
  };

  const openLink = (url: string) =>
    openBrowserAsync(url).catch(() =>
      toast.show({ label: "Couldn't open the link" }),
    );

  const pickupWindows = waitingPickup
    ? windows.filter((w) => w !== job.pickupWindow)
    : windows;

  /** The one step to take now, if any. `missing` says what it still needs. */
  let action:
    | { label: string; missing?: string; onPress: () => void }
    | undefined;
  if (job.status === "accepted" && job.paidAt) {
    action = {
      label: "Start printing",
      onPress: () =>
        run(
          () => start.mutateAsync({ id: job.id }),
          "Printing started",
          "Can't start printing yet",
        ),
    };
  } else if (job.status === "printing") {
    action = {
      label: "Mark ready",
      missing:
        modelsLeft > 0
          ? job.lines.length === 1
            ? "Tick the model as printed first."
            : `Tick all ${job.lines.length} models as printed first. ${modelsLeft} still to go.`
          : !pickupWindow
            ? "Choose a pickup window first."
            : undefined,
      onPress: () =>
        run(
          () => markReady.mutateAsync({ id: job.id, window: pickupWindow }),
          `Marked ready. ${customer.firstName} has your pickup window.`,
          "Couldn't mark it ready",
          () => setPickupWindow(""),
        ),
    };
  } else if (job.status === "ready" && !job.handedOverAt) {
    action = {
      label: "Confirm handover",
      missing:
        code.length !== 4
          ? `Enter ${customer.firstName}'s 4-digit pickup code first.`
          : undefined,
      onPress: () =>
        run(
          async () => {
            const result = await handover.mutateAsync({ id: job.id, code });
            // A wrong code is cleared, ready to type again
            if (!result.ok && result.code === "wrong_code") {
              codeText.set("");
              setCode("");
            }
            return result;
          },
          "Handed over",
          (errorCode) =>
            errorCode === "wrong_code"
              ? "Code didn't match"
              : "Couldn't confirm the handover",
          () => {
            codeText.set("");
            setCode("");
          },
        ),
    };
  }

  const form = (
    <Host seedColor={accent} style={{ flex: 1 }}>
      <Stack.Screen
        options={{
          title: job.id,
          headerTitleStyle: { fontFamily: "GeistMono_400Regular" },
        }}
      />
      <FieldGroup>
        <FieldGroup.Section>
          <ListItem
            supportingText={`${jobStatusLabel(job)} · ${plural(job.models, "model")} · ${plural(job.pieces, "piece")} · Accepted ${dateTime(job.acceptedAt)}`}
          >
            {job.title}
          </ListItem>
        </FieldGroup.Section>

        {ended ? (
          <FieldGroup.Section
            title={
              job.status === "released"
                ? job.release?.unpaid
                  ? `${customer.firstName} didn't pay in 24 hours`
                  : job.release?.byCustomer
                    ? `${customer.firstName} declined your price`
                    : "You released this order"
                : `${customer.firstName} cancelled this order`
            }
          >
            {job.status === "released" &&
            job.release &&
            !job.release.byCustomer ? (
              <ListItem supportingText={job.release.reason}>
                Your reason
              </ListItem>
            ) : null}
            {job.status === "released" && job.release ? (
              <ListItem trailing={<Text>{dateTime(job.release.at)}</Text>}>
                {job.release.byCustomer ? "Ended" : "Released"}
              </ListItem>
            ) : null}
            {job.status === "cancelled" && job.cancelledAt ? (
              <ListItem trailing={<Text>{dateTime(job.cancelledAt)}</Text>}>
                Cancelled
              </ListItem>
            ) : null}
            <ListItem
              trailing={
                <Text>
                  {job.chatDeletesOn
                    ? dayLabel(job.chatDeletesOn)
                    : "Kept for the dispute"}
                </Text>
              }
            >
              Chat deleted
            </ListItem>
            <FieldGroup.SectionFooter>
              <Text>
                {job.status === "released"
                  ? `${customer.firstName} can choose new Makers. You won't be asked for this order again.`
                  : "Stop printing. The order is closed and nothing is handed over."}
              </Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>
        ) : (
          <FieldGroup.Section title="Status">
            <RNHostView matchContents={{ vertical: true }}>
              <Timeline size="sm" density="compact">
                {job.steps.map((step) => {
                  const done = step.state === "done";
                  const current = step.state === "current";
                  const time = step.at
                    ? dateTime(step.at)
                    : current
                      ? "Now"
                      : undefined;
                  return (
                    <Timeline.Item
                      key={step.key}
                      status={done ? "success" : current ? "current" : "muted"}
                    >
                      <Timeline.Rail />
                      <Timeline.Content
                        accessibilityState={{ selected: current }}
                      >
                        <Timeline.Title
                          className={done || current ? undefined : "text-muted"}
                        >
                          {step.label}
                        </Timeline.Title>
                        {time ? (
                          <Timeline.Description>{time}</Timeline.Description>
                        ) : null}
                      </Timeline.Content>
                    </Timeline.Item>
                  );
                })}
              </Timeline>
            </RNHostView>
            {job.quote ? (
              <ListItem
                supportingText={
                  job.quote.note
                    ? `${youGet(job.quote.totalCents)}\nYour note to the customer: ${job.quote.note}`
                    : youGet(job.quote.totalCents)
                }
                trailing={<Text>{sgd(job.quote.totalCents)}</Text>}
              >
                Your total
              </ListItem>
            ) : null}
            {job.status === "accepted" && !job.paidAt ? (
              <ListItem
                supportingText={`You can start printing once they've paid.${job.payBy ? ` They have until ${dateTime(job.payBy)}. If they don't pay, the order goes back to them.` : ""}`}
              >
                {`Waiting for ${customer.firstName} to pay`}
              </ListItem>
            ) : null}
            {job.status === "accepted" && job.paidAt ? (
              <ListItem trailing={<Text>{dateTime(job.paidAt)}</Text>}>
                {`${customer.firstName} paid`}
              </ListItem>
            ) : null}
            {job.status === "ready" && job.handedOverAt ? (
              <ListItem
                supportingText={`Waiting for ${customer.firstName} to confirm they collected ${job.pieces === 1 ? "it" : `all ${job.pieces} pieces`}.`}
              >
                {`Handed over ${dateTime(job.handedOverAt)}`}
              </ListItem>
            ) : null}
            {job.status === "collected" && job.collectedAt ? (
              <ListItem>
                {`${customer.firstName} confirmed collection on ${dateTime(job.collectedAt)}.`}
              </ListItem>
            ) : null}
            {inProgress && job.readyOn ? (
              <FieldGroup.SectionFooter>
                <Text>
                  {`You told ${customer.firstName} it would be ready by ${dayLabel(job.readyOn)}.`}
                </Text>
              </FieldGroup.SectionFooter>
            ) : null}
          </FieldGroup.Section>
        )}

        {job.status === "printing" ? (
          <FieldGroup.Section
            title={`Printed · ${job.lines.length - modelsLeft} of ${plural(job.lines.length, "model")} done`}
          >
            {job.lines.map((line) => (
              <Checkbox
                key={line.id}
                label={`${line.name} ×${line.quantity}`}
                value={printedIds.includes(line.id)}
                onValueChange={(on) => toggleLine(line.id, on)}
              />
            ))}
          </FieldGroup.Section>
        ) : null}

        {job.status === "printing" || waitingPickup ? (
          <FieldGroup.Section
            title={waitingPickup ? "Change pickup time" : "Pickup window"}
          >
            {waitingPickup ? (
              <ListItem trailing={<Text>{job.pickupWindow}</Text>}>
                Current window
              </ListItem>
            ) : null}
            <Picker
              selectedValue={pickupWindow}
              onValueChange={(value: string) => setPickupWindow(value)}
              accessibilityLabel={
                waitingPickup ? "New pickup window" : "Pickup window"
              }
            >
              {pickupWindow === "" ? (
                <Picker.Item
                  label={
                    waitingPickup
                      ? "Choose a new pickup window"
                      : "Choose a pickup window"
                  }
                  value=""
                />
              ) : null}
              {pickupWindows.map((w) => (
                <Picker.Item key={w} label={w} value={w} />
              ))}
            </Picker>
            {waitingPickup ? (
              <Button
                variant="text"
                label="Change pickup time"
                disabled={!pickupWindow || isPending}
                onPress={() =>
                  run(
                    () =>
                      changeWindow.mutateAsync({
                        id: job.id,
                        window: pickupWindow,
                      }),
                    `Pickup time changed. ${customer.firstName} can see it.`,
                    "Couldn't change the pickup time",
                    () => setPickupWindow(""),
                  )
                }
              />
            ) : null}
            <FieldGroup.SectionFooter>
              <Text>
                {waitingPickup
                  ? `${customer.firstName} sees the new time in chat. Agree it with them there first.`
                  : `Marking the order ready sends this window to ${customer.firstName}. They already have your postal code. Agree the exact spot in chat.`}
              </Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>
        ) : null}

        {inProgress || (job.status === "ready" && !job.handedOverAt) ? (
          <FieldGroup.Section title="Handover">
            {job.status === "ready" ? (
              <TextInput
                value={codeText}
                onChangeText={(text) => {
                  const digits = text.replace(/\D/g, "").slice(0, 4);
                  if (digits !== text) codeText.set(digits);
                  setCode(digits);
                  if (digits.length === 4) Keyboard.dismiss();
                }}
                keyboardType="number-pad"
                maxLength={4}
                placeholder="4-digit pickup code"
                accessibilityLabel="Pickup code"
                placeholderTextColor={fieldPlaceholder}
                selectionColor={accent}
                cursorColor={accent}
                style={fieldStyle}
                textStyle={{ color: fieldForeground }}
              />
            ) : null}
            <FieldGroup.SectionFooter>
              <Text>
                {job.status === "ready"
                  ? `Hand over ${job.pieces === 1 ? "the piece" : `all ${job.pieces} pieces together`}. Ask ${customer.firstName} to show the 4-digit code on their order page.`
                  : `${customer.firstName} shows you one 4-digit code for the whole order. Entering it opens once the order is ready to collect.`}
              </Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>
        ) : null}

        <FieldGroup.Section title="Customer">
          <ListItem
            supportingText={`${customer.area} · ${km(customer.distanceKm)} · ${plural(customer.ordersCount, "order")} on ${brand.name}`}
          >
            {customer.name}
          </ListItem>
          <ListItem
            onPress={() =>
              router.push({
                pathname: "/jobs/chat/[jobId]",
                params: { jobId: job.id },
              })
            }
            trailing={
              job.unread > 0 ? (
                <Text textStyle={{ color: danger, fontWeight: "600" }}>
                  {`${job.unread} new`}
                </Text>
              ) : undefined
            }
          >
            <Text textStyle={{ color: link }}>
              {chatReadOnly ? "Read chat" : `Chat with ${customer.firstName}`}
            </Text>
          </ListItem>
        </FieldGroup.Section>

        <FieldGroup.Section title="Models">
          {job.lines.map((line) => (
            <ListItem
              key={line.id}
              supportingText={[
                `${materialName(line.material)} · ${line.colour.name} · ×${line.quantity}`,
                [
                  line.sizeMm ? dimensions(line.sizeMm) : "Check the link",
                  line.grams !== undefined ? `${line.grams} g` : null,
                  line.minutes !== undefined ? duration(line.minutes) : null,
                ]
                  .filter(Boolean)
                  .join(" · "),
                line.note ? `Customer's note: ${line.note}` : null,
              ]
                .filter(Boolean)
                .join("\n")}
            >
              {line.name}
            </ListItem>
          ))}
          {job.grams !== undefined && job.minutes !== undefined ? (
            <ListItem
              trailing={
                <Text>{`×${job.pieces} · ${job.grams} g · ${duration(job.minutes)}`}</Text>
              }
            >
              Total
            </ListItem>
          ) : null}
        </FieldGroup.Section>

        {/* Files stay with the Maker only while the order is theirs */}
        {!ended && (job.files.length > 0 || linked.length > 0) ? (
          <FieldGroup.Section title="Files">
            {job.files.map((f) => (
              <ListItem
                key={f.id}
                supportingText={
                  downloading === f.id
                    ? "Downloading…"
                    : `${f.modelName} · ${formatBytes(f.sizeBytes)}`
                }
                onPress={downloading ? undefined : () => download(f)}
              >
                <Text textStyle={{ color: link }}>{f.name}</Text>
              </ListItem>
            ))}
            {linked.map((l) => (
              <ListItem
                key={l.id}
                supportingText="Sent as a link too."
                onPress={() => l.sourceUrl && openLink(l.sourceUrl)}
              >
                <Text textStyle={{ color: link }}>{l.name}</Text>
              </ListItem>
            ))}
            {job.files.length > 0 ? (
              <FieldGroup.SectionFooter>
                <Text>
                  Tap a file to download it, then save it or open it in your
                  slicer.
                </Text>
              </FieldGroup.SectionFooter>
            ) : null}
          </FieldGroup.Section>
        ) : null}

        {inProgress ? (
          <FieldGroup.Section title="Can't finish this order?">
            <ListItem
              onPress={() =>
                router.push({
                  pathname: "/release/[jobId]",
                  params: { jobId: job.id },
                })
              }
            >
              <Text textStyle={{ color: danger }}>Release whole order</Text>
            </ListItem>
            <FieldGroup.SectionFooter>
              <Text>
                {`Releasing returns the whole order${job.models > 1 ? `, all ${job.models} models,` : ""} to ${customer.firstName} to choose another Maker. You can't release part of it.`}
              </Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>
        ) : null}
      </FieldGroup>
    </Host>
  );

  return (
    <View className="flex-1 bg-background">
      {form}
      {action && !keyboardShown ? (
        <View
          className="border-t border-border bg-background px-4 pt-4"
          style={{ paddingBottom: insets.bottom + 16 }}
        >
          <View className="w-full max-w-2xl self-center gap-2">
            {action.missing ? (
              <Typography type="body-sm" color="muted" align="center">
                {action.missing}
              </Typography>
            ) : null}
            <Host
              matchContents={{ vertical: true }}
              seedColor={accent}
              style={{ width: "100%" }}
            >
              <Button
                variant="filled"
                modifiers={Platform.OS === "ios" ? [controlSize("large")] : []}
                disabled={!!action.missing || isPending}
                onPress={action.onPress}
              >
                <Text
                  style={{ width: "100%" }}
                  modifiers={
                    Platform.OS === "ios" ? [frame({ maxWidth: Infinity })] : []
                  }
                >
                  {action.label}
                </Text>
              </Button>
            </Host>
          </View>
        </View>
      ) : null}
    </View>
  );
}
