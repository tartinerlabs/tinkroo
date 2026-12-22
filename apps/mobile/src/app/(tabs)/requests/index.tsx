import { Button, Text } from "@expo/ui";
import { controlSize } from "@expo/ui/swift-ui/modifiers";
import { AccountToolbar } from "@mobile/components/account-button";
import { Host } from "@mobile/components/host";
import { useMakerSetup } from "@mobile/components/maker-setup";
import { ModelTile } from "@mobile/components/model-tile";
import {
  closedText,
  dayLabel,
  expiresIn,
  km,
  requestSpec,
  sentTo,
} from "@mobile/data/jobs";
import { useTRPC } from "@mobile/lib/trpc";
import { useToast } from "@mobile/lib/use-toast";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Request } from "@web/lib/data/types";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import {
  ListGroup,
  Separator,
  SkeletonGroup,
  Typography,
  useThemeColor,
} from "heroui-native";
import { EmptyState } from "heroui-native-pro";
import { Fragment, useTransition } from "react";
import { Platform, RefreshControl, ScrollView, View } from "react-native";

const largeButton = Platform.OS === "ios" ? [controlSize("large")] : [];

function RequestList({ requests }: { requests: Request[] }) {
  const router = useRouter();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const link = useThemeColor("link");
  const [isPending, startTransition] = useTransition();
  const { mutateAsync: dismiss } = useMutation(
    trpc.maker.dismissRequest.mutationOptions(),
  );

  const onDismiss = (id: string) =>
    startTransition(async () => {
      try {
        const result = await dismiss({ id });
        if (!result.ok) toast.show({ label: result.error });
        await queryClient.invalidateQueries({
          queryKey: trpc.maker.requests.queryKey(),
        });
      } catch {
        toast.show({ label: "Couldn't dismiss it. Try again." });
      }
    });

  return (
    <ListGroup accessibilityLabel="Requests">
      {requests.map((r, index) => {
        const open = r.state === "open";
        const expiry = expiresIn(r.expiresAt);
        return (
          <Fragment key={r.id}>
            {index > 0 ? <Separator className="mx-4" /> : null}
            <ListGroup.Item
              accessibilityRole={open ? "button" : undefined}
              accessibilityLabel={
                open
                  ? [
                      r.title,
                      requestSpec(r),
                      `${r.customerArea}, ${km(r.distanceKm)}`,
                      expiry.text,
                    ].join(", ")
                  : `${r.title}, ${closedText(r)[0]}`
              }
              // The Dismiss button sits inside this row, which screen readers
              // read as one element, so it is offered as a row action too.
              accessibilityActions={
                open
                  ? undefined
                  : [{ name: "dismiss", label: `Dismiss ${r.title}` }]
              }
              onAccessibilityAction={({ nativeEvent }) => {
                if (nativeEvent.actionName === "dismiss" && !isPending) {
                  onDismiss(r.id);
                }
              }}
              onPress={
                open
                  ? () =>
                      router.push({
                        pathname: "/requests/[requestId]",
                        params: { requestId: r.id },
                      })
                  : undefined
              }
            >
              <ListGroup.ItemPrefix>
                <ModelTile
                  hex={open ? (r.lines[0]?.colour.hex ?? "#e7e5e4") : "#e7e5e4"}
                  size={48}
                  kind={r.lines[0]?.sourceUrl ? "link" : "file"}
                />
              </ListGroup.ItemPrefix>
              <ListGroup.ItemContent className="gap-1">
                <ListGroup.ItemTitle
                  className={open ? undefined : "text-muted"}
                >
                  {r.title}
                </ListGroup.ItemTitle>
                <ListGroup.ItemDescription>
                  {open ? requestSpec(r) : closedText(r)[0]}
                </ListGroup.ItemDescription>
                {open ? (
                  <>
                    <ListGroup.ItemDescription>
                      {`${r.customerArea} · ${km(r.distanceKm)} · ${sentTo(r.otherOwners)}`}
                    </ListGroup.ItemDescription>
                    <ListGroup.ItemDescription
                      className={expiry.soon ? "text-warning" : undefined}
                    >
                      {expiry.text}
                    </ListGroup.ItemDescription>
                  </>
                ) : null}
              </ListGroup.ItemContent>
              {open ? (
                <ListGroup.ItemSuffix />
              ) : (
                <Host
                  matchContents
                  seedColor={link}
                  accessible
                  accessibilityRole="button"
                  accessibilityLabel={`Dismiss ${r.title}`}
                >
                  <Button
                    variant="text"
                    disabled={isPending}
                    onPress={() => onDismiss(r.id)}
                  >
                    <Text textStyle={{ color: link, fontWeight: "600" }}>
                      Dismiss
                    </Text>
                  </Button>
                </Host>
              )}
            </ListGroup.Item>
          </Fragment>
        );
      })}
    </ListGroup>
  );
}

export default function RequestsScreen() {
  const trpc = useTRPC();
  const router = useRouter();
  const muted = useThemeColor("muted");
  const accent = useThemeColor("accent");
  const [success, warning] = useThemeColor(["success", "warning"]);
  const { toast } = useToast();
  const setup = useMakerSetup();
  const requests = useQuery(trpc.maker.requests.queryOptions());
  const settings = useQuery(trpc.settings.requests.get.queryOptions());
  const [isPending, startTransition] = useTransition();
  const refresh = () =>
    startTransition(async () => {
      const results = await Promise.all([
        setup.refetch(),
        requests.refetch(),
        settings.refetch(),
      ]);
      if (results.some((r) => r.isError))
        toast.show({ label: "Couldn't refresh. Check your connection." });
    });

  if (setup.isPending || requests.isPending) {
    return (
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        className="bg-background"
        contentContainerClassName="w-full max-w-2xl self-center p-4 gap-6"
      >
        <AccountToolbar showLogIn={false} />
        <SkeletonGroup
          accessible
          accessibilityLabel="Loading requests"
          className="gap-6"
        >
          <ListGroup>
            <ListGroup.Item>
              <ListGroup.ItemPrefix>
                <SkeletonGroup.Item className="size-6 rounded-full" />
              </ListGroup.ItemPrefix>
              <ListGroup.ItemContent>
                <SkeletonGroup.Item className="h-4 w-1/2 rounded-md" />
              </ListGroup.ItemContent>
            </ListGroup.Item>
          </ListGroup>
          <ListGroup>
            {[0, 1, 2].map((index) => (
              <Fragment key={index}>
                {index > 0 ? <Separator className="mx-4" /> : null}
                <ListGroup.Item>
                  <ListGroup.ItemPrefix>
                    <SkeletonGroup.Item className="size-12 rounded-xl" />
                  </ListGroup.ItemPrefix>
                  <ListGroup.ItemContent className="gap-2">
                    <SkeletonGroup.Item className="h-4 w-3/4 rounded-md" />
                    <SkeletonGroup.Item className="h-3 w-1/2 rounded-md" />
                    <SkeletonGroup.Item className="h-3 w-2/3 rounded-md" />
                    <SkeletonGroup.Item className="h-3 w-1/3 rounded-md" />
                  </ListGroup.ItemContent>
                </ListGroup.Item>
              </Fragment>
            ))}
          </ListGroup>
        </SkeletonGroup>
      </ScrollView>
    );
  }

  // A failed refresh keeps the requests already loaded.
  if (!setup.data || !requests.data) {
    return (
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        className="bg-background"
        contentContainerClassName="w-full max-w-2xl self-center p-4 pt-8"
      >
        <AccountToolbar />
        <EmptyState>
          <EmptyState.Header>
            <EmptyState.Media variant="icon">
              <SymbolView
                name={{ ios: "wifi.exclamationmark", android: "wifi_off" }}
                size={26}
                tintColor={muted}
              />
            </EmptyState.Media>
            <EmptyState.Title className="font-semibold">
              Couldn't load requests
            </EmptyState.Title>
            <EmptyState.Description>
              Check your connection and try again.
            </EmptyState.Description>
          </EmptyState.Header>
          <EmptyState.Content>
            <Host matchContents seedColor={accent}>
              <Button
                variant="filled"
                label="Try again"
                modifiers={largeButton}
                onPress={() => {
                  setup.refetch();
                  requests.refetch();
                }}
              />
            </Host>
          </EmptyState.Content>
        </EmptyState>
      </ScrollView>
    );
  }

  const {
    acceptingJobs,
    canGoLive,
    payouts,
    payoutsActionNeeded,
    payoutsStarted,
  } = setup.data.state;
  // Customers only see Makers whose payouts are on.
  const isHidden = acceptingJobs && !payouts;
  const breakUntil = settings.data?.breakUntil;
  const breakDay =
    acceptingJobs && !isHidden && breakUntil ? dayLabel(breakUntil) : undefined;

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      className="bg-background"
      contentContainerClassName="w-full max-w-2xl self-center p-4 gap-6"
      refreshControl={
        <RefreshControl
          refreshing={isPending}
          onRefresh={refresh}
          tintColor={muted}
          colors={[accent]}
        />
      }
    >
      <AccountToolbar />

      <ListGroup accessibilityLabel="Requests setting">
        <ListGroup.Item
          accessibilityRole="button"
          accessibilityHint={
            breakDay ? "Changes your break" : "Opens your Maker setup"
          }
          onPress={() =>
            breakDay
              ? router.push("/settings/requests", { withAnchor: true })
              : router.push("/maker-setup")
          }
        >
          <ListGroup.ItemPrefix>
            <SymbolView
              name={
                isHidden
                  ? { ios: "exclamationmark.triangle.fill", android: "warning" }
                  : acceptingJobs && !breakDay
                    ? { ios: "checkmark.circle.fill", android: "check_circle" }
                    : { ios: "pause.circle.fill", android: "pause_circle" }
              }
              size={22}
              tintColor={
                isHidden
                  ? warning
                  : acceptingJobs && !breakDay
                    ? success
                    : muted
              }
            />
          </ListGroup.ItemPrefix>
          <ListGroup.ItemContent>
            <ListGroup.ItemTitle>
              {isHidden
                ? "Customers can't see you yet"
                : breakDay
                  ? `On a break until ${breakDay}`
                  : acceptingJobs
                    ? "Accepting requests"
                    : "Not accepting requests"}
            </ListGroup.ItemTitle>
            {isHidden ? (
              <ListGroup.ItemDescription>
                {payoutsActionNeeded
                  ? "Stripe needs a few more details before we can pay you. Finish Get paid in your Maker setup."
                  : payoutsStarted
                    ? "Stripe is checking your details so we can pay you. This usually takes a few minutes."
                    : "Finish Get paid in your Maker setup, so we can pay you."}
              </ListGroup.ItemDescription>
            ) : null}
          </ListGroup.ItemContent>
          <ListGroup.ItemSuffix />
        </ListGroup.Item>
      </ListGroup>

      <View className="gap-2">
        {requests.data.length > 0 ? (
          <>
            <RequestList requests={requests.data} />
            <Typography.Paragraph type="body-xs" color="muted" className="px-4">
              Customers near you chose you for these. Each waits 24 hours, and
              the first Maker to accept gets the job.
            </Typography.Paragraph>
          </>
        ) : (
          <EmptyState>
            <EmptyState.Header>
              <EmptyState.Media variant="icon">
                <SymbolView
                  name={
                    acceptingJobs && !breakDay
                      ? { ios: "tray", android: "inbox" }
                      : { ios: "pause.circle", android: "pause_circle" }
                  }
                  size={26}
                  tintColor={muted}
                />
              </EmptyState.Media>
              <EmptyState.Title className="font-semibold">
                {breakDay
                  ? "You're on a break"
                  : acceptingJobs
                    ? "No requests right now"
                    : "You're paused"}
              </EmptyState.Title>
              <EmptyState.Description>
                {isHidden
                  ? "Customers can choose you once Get paid is finished."
                  : breakDay
                    ? `Customers can choose you again from ${breakDay}. Jobs you've already accepted aren't affected.`
                    : acceptingJobs
                      ? "When a customer near you chooses you for an order, it shows up here. Keep your stock up to date so more customers can choose you."
                      : "Customers won't see you while Accept new requests is off. Jobs you've already accepted aren't affected."}
              </EmptyState.Description>
            </EmptyState.Header>
            <EmptyState.Content>
              <Host matchContents seedColor={accent}>
                <Button
                  variant={acceptingJobs && !isHidden ? "outlined" : "filled"}
                  label={
                    isHidden
                      ? "Open Maker setup"
                      : acceptingJobs
                        ? "Update stock"
                        : canGoLive
                          ? "Open Maker setup"
                          : "Finish setup"
                  }
                  modifiers={largeButton}
                  onPress={() =>
                    router.push(
                      acceptingJobs && !isHidden
                        ? "/maker-setup/filament"
                        : "/maker-setup",
                    )
                  }
                />
              </Host>
            </EmptyState.Content>
          </EmptyState>
        )}
      </View>
    </ScrollView>
  );
}
