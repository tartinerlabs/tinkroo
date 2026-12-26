import { Button } from "@expo/ui";
import { controlSize } from "@expo/ui/swift-ui/modifiers";
import { AccountToolbar } from "@mobile/components/account-button";
import { Host } from "@mobile/components/host";
import { ModelTile } from "@mobile/components/model-tile";
import { jobSpec, jobStatusLabel, jobWhen } from "@mobile/data/jobs";
import { useTRPC } from "@mobile/lib/trpc";
import { useToast } from "@mobile/lib/use-toast";
import { useQuery } from "@tanstack/react-query";
import type { Job } from "@web/lib/data/types";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import {
  Chip,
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
              jobStatusLabel(job),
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
                <Chip
                  size="sm"
                  variant="soft"
                  color={
                    job.status === "accepted" && !job.paidAt
                      ? "default"
                      : (statusColor[job.status] ?? "default")
                  }
                >
                  <Chip.Label>{jobStatusLabel(job)}</Chip.Label>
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
                  name={{ ios: "bubble.left.fill", android: "chat_bubble" }}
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
  const { toast } = useToast();
  const jobs = useQuery(trpc.maker.jobs.queryOptions());
  const [isPending, startTransition] = useTransition();
  const refresh = () =>
    startTransition(async () => {
      const { isError } = await jobs.refetch();
      if (isError)
        toast.show({ label: "Couldn't refresh. Check your connection." });
    });

  if (jobs.isPending) {
    return (
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        className="bg-background"
        contentContainerClassName="w-full max-w-2xl self-center p-4 gap-6"
      >
        <AccountToolbar showLogIn={false} />
        <SkeletonGroup
          accessible
          accessibilityLabel="Loading jobs"
          className="gap-2"
        >
          <SkeletonGroup.Item className="mx-4 h-4 w-24 rounded-md" />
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
                    <SkeletonGroup.Item className="h-6 w-24 rounded-full" />
                    <SkeletonGroup.Item className="h-3 w-1/2 rounded-md" />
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

  // A failed refresh keeps the jobs already loaded.
  if (!jobs.data) {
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
                onPress={() => jobs.refetch()}
              />
            </Host>
          </EmptyState.Content>
        </EmptyState>
      </ScrollView>
    );
  }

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
      {jobs.data.length > 0 ? (
        jobs.data.map((group) => (
          <View key={group.key} className="gap-2">
            <SectionTitle>{group.title}</SectionTitle>
            <JobList jobs={group.jobs} label={`${group.title} jobs`} />
          </View>
        ))
      ) : (
        <EmptyState>
          <EmptyState.Header>
            <EmptyState.Media variant="icon">
              <SymbolView
                name={{ ios: "printer", android: "print" }}
                size={26}
                tintColor={muted}
              />
            </EmptyState.Media>
            <EmptyState.Title className="font-semibold">
              No jobs yet
            </EmptyState.Title>
            <EmptyState.Description>
              Requests you accept show up here, from printing to handover.
            </EmptyState.Description>
          </EmptyState.Header>
          <EmptyState.Content>
            <Host matchContents seedColor={accent}>
              <Button
                variant="outlined"
                label="See requests"
                modifiers={largeButton}
                onPress={() => router.navigate("/requests")}
              />
            </Host>
          </EmptyState.Content>
        </EmptyState>
      )}
    </ScrollView>
  );
}
