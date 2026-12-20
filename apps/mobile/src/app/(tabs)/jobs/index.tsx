import { Button, Host, Text } from "@expo/ui";
import { controlSize } from "@expo/ui/swift-ui/modifiers";
import { AccountToolbar } from "@mobile/components/account-button";
import { useMakerSetup } from "@mobile/components/maker-setup";
import { ModelTile } from "@mobile/components/model-tile";
import {
  closedText,
  expiresIn,
  JOB_STATUS_LABEL,
  jobSpec,
  jobWhen,
  km,
  requestSpec,
  sentTo,
} from "@mobile/data/jobs";
import { useTRPC } from "@mobile/lib/trpc";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Job, Request } from "@web/lib/data/types";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import {
  Chip,
  ListGroup,
  Separator,
  Typography,
  useThemeColor,
  useToast,
} from "heroui-native";
import { EmptyState } from "heroui-native-pro";
import { Fragment, useTransition } from "react";
import { ActivityIndicator, Platform, ScrollView, View } from "react-native";

const largeButton = Platform.OS === "ios" ? [controlSize("large")] : [];

const statusColor = {
  accepted: "accent",
  printing: "accent",
  ready: "success",
  collected: "default",
  released: "warning",
  cancelled: "default",
} as const;

function SectionTitle({ children }: { children: string }) {
  return (
    <Typography
      type="body-sm"
      weight="semibold"
      color="muted"
      accessibilityRole="header"
      className="px-4"
    >
      {children}
    </Typography>
  );
}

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
              onPress={
                open
                  ? () =>
                      router.push({
                        pathname: "/jobs/request/[requestId]",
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

function JobList({ jobs, label }: { jobs: Job[]; label: string }) {
  const router = useRouter();
  const link = useThemeColor("link");
  return (
    <ListGroup accessibilityLabel={label}>
      {jobs.map((job, index) => (
        <Fragment key={job.id}>
          {index > 0 ? <Separator className="mx-4" /> : null}
          <ListGroup.Item
            accessibilityRole="button"
            accessibilityLabel={[
              job.title,
              JOB_STATUS_LABEL[job.status],
              jobSpec(job),
              job.customer.name,
              jobWhen(job),
              job.unread
                ? `${job.unread} unread ${job.unread === 1 ? "message" : "messages"}`
                : null,
            ]
              .filter(Boolean)
              .join(", ")}
            onPress={() =>
              router.push({
                pathname: "/jobs/[jobId]",
                params: { jobId: job.id },
              })
            }
          >
            <ListGroup.ItemPrefix>
              <ModelTile
                hex={job.lines[0]?.colour.hex ?? "#e7e5e4"}
                size={48}
                kind={job.lines[0]?.sourceUrl ? "link" : "file"}
              />
            </ListGroup.ItemPrefix>
            <ListGroup.ItemContent className="gap-1">
              <ListGroup.ItemTitle>{job.title}</ListGroup.ItemTitle>
              <View className="items-start">
                <Chip size="sm" variant="soft" color={statusColor[job.status]}>
                  <Chip.Label>{JOB_STATUS_LABEL[job.status]}</Chip.Label>
                </Chip>
              </View>
              <ListGroup.ItemDescription>
                {jobSpec(job)}
              </ListGroup.ItemDescription>
              <ListGroup.ItemDescription>
                {`${job.customer.name} · ${jobWhen(job)}`}
              </ListGroup.ItemDescription>
            </ListGroup.ItemContent>
            {job.unread ? (
              <View className="flex-row items-center gap-1">
                <SymbolView
                  name="bubble.left.fill"
                  size={14}
                  tintColor={link}
                />
                <Typography
                  type="body-sm"
                  weight="semibold"
                  className="text-link tabular-nums"
                >
                  {job.unread}
                </Typography>
              </View>
            ) : null}
            <ListGroup.ItemSuffix />
          </ListGroup.Item>
        </Fragment>
      ))}
    </ListGroup>
  );
}

export default function JobsScreen() {
  const trpc = useTRPC();
  const router = useRouter();
  const muted = useThemeColor("muted");
  const accent = useThemeColor("accent");
  const success = useThemeColor("success");
  const setup = useMakerSetup();
  const requests = useQuery(trpc.maker.requests.queryOptions());
  const jobs = useQuery(trpc.maker.jobs.queryOptions());

  if (setup.isPending || requests.isPending || jobs.isPending) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <AccountToolbar showLogIn={false} />
        <ActivityIndicator accessibilityLabel="Loading jobs" />
      </View>
    );
  }

  if (setup.isError || requests.isError || jobs.isError) {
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
                name="wifi.exclamationmark"
                size={26}
                tintColor={muted}
              />
            </EmptyState.Media>
            <EmptyState.Title className="font-semibold">
              Couldn't load your jobs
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
                  jobs.refetch();
                }}
              />
            </Host>
          </EmptyState.Content>
        </EmptyState>
      </ScrollView>
    );
  }

  const { acceptingJobs, canGoLive } = setup.data.state;

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      className="bg-background"
      contentContainerClassName="w-full max-w-2xl self-center p-4 gap-6"
    >
      <AccountToolbar />

      <ListGroup accessibilityLabel="Requests setting">
        <ListGroup.Item
          accessibilityRole="button"
          accessibilityHint="Opens your Maker setup"
          onPress={() => router.push("/maker-setup")}
        >
          <ListGroup.ItemPrefix>
            <SymbolView
              name={
                acceptingJobs ? "checkmark.circle.fill" : "pause.circle.fill"
              }
              size={22}
              tintColor={acceptingJobs ? success : muted}
            />
          </ListGroup.ItemPrefix>
          <ListGroup.ItemContent>
            <ListGroup.ItemTitle>
              {acceptingJobs ? "Accepting requests" : "Not accepting requests"}
            </ListGroup.ItemTitle>
          </ListGroup.ItemContent>
          <ListGroup.ItemSuffix />
        </ListGroup.Item>
      </ListGroup>

      <View className="gap-2">
        <SectionTitle>Requests</SectionTitle>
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
                  name={acceptingJobs ? "tray" : "pause.circle"}
                  size={26}
                  tintColor={muted}
                />
              </EmptyState.Media>
              <EmptyState.Title className="font-semibold">
                {acceptingJobs ? "No requests right now" : "You're paused"}
              </EmptyState.Title>
              <EmptyState.Description>
                {acceptingJobs
                  ? "When a customer near you chooses you for an order, it shows up here. Keep your stock up to date so more customers can choose you."
                  : "Customers won't see you while Accept new requests is off. Jobs you've already accepted aren't affected."}
              </EmptyState.Description>
            </EmptyState.Header>
            <EmptyState.Content>
              <Host matchContents seedColor={accent}>
                <Button
                  variant={acceptingJobs ? "outlined" : "filled"}
                  label={
                    acceptingJobs
                      ? "Update stock"
                      : canGoLive
                        ? "Accept new requests"
                        : "Finish setup"
                  }
                  modifiers={largeButton}
                  onPress={() =>
                    router.push(
                      acceptingJobs ? "/maker-setup/filament" : "/maker-setup",
                    )
                  }
                />
              </Host>
            </EmptyState.Content>
          </EmptyState>
        )}
      </View>

      {jobs.data.length > 0 ? (
        jobs.data.map((group) => (
          <View key={group.key} className="gap-2">
            <SectionTitle>{group.title}</SectionTitle>
            <JobList jobs={group.jobs} label={`${group.title} jobs`} />
          </View>
        ))
      ) : (
        <View className="gap-2">
          <SectionTitle>Jobs</SectionTitle>
          <Typography.Paragraph type="body-sm" color="muted" className="px-4">
            Requests you accept show up here, from printing to handover.
          </Typography.Paragraph>
        </View>
      )}
    </ScrollView>
  );
}
