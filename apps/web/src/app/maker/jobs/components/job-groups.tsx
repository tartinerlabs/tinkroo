import { Card, Chip, Table } from "@heroui/react";
import { buttonVariants } from "@heroui/styles";
import { EmptyState } from "@heroui-pro/react";
import { StatusChip } from "@web/components/status-chip";
import { listMyJobs } from "@web/lib/data";
import type { Job } from "@web/lib/data/types";
import { formatDateTime, formatDay } from "@web/lib/format";
import { ClipboardList } from "lucide-react";
import NextLink from "next/link";
import type { ReactNode } from "react";

const nums = (text: string) => (
  <span className="whitespace-nowrap font-mono tabular-nums">{text}</span>
);

/** One model shows its material, colour and quantity; several show counts. */
function spec(job: Job): ReactNode {
  const [line] = job.lines;
  if (job.lines.length === 1 && line)
    return (
      <>
        {line.material.toUpperCase()} · {line.colour.name} ·{" "}
        {nums(`×${line.quantity}`)}
      </>
    );
  return (
    <>
      {nums(String(job.models))} models · {nums(String(job.pieces))}{" "}
      {job.pieces === 1 ? "piece" : "pieces"}
    </>
  );
}

/** The time that matters for each stage. */
function when(job: Job): ReactNode {
  switch (job.status) {
    case "ready":
      if (job.handedOverAt)
        return <>Handed over {nums(formatDateTime(job.handedOverAt))}</>;
      return job.pickupWindow ? nums(job.pickupWindow) : "Ready";
    case "printing":
      return job.printingAt ? (
        <>Started {nums(formatDateTime(job.printingAt))}</>
      ) : (
        "Printing"
      );
    case "accepted":
      return job.readyOn ? (
        <>Ready by {nums(formatDay(job.readyOn))}</>
      ) : (
        "Accepted"
      );
    case "collected":
      return job.collectedAt ? nums(formatDay(job.collectedAt)) : null;
    case "released":
      return job.release ? (
        <>
          {job.release.byCustomer ? "Ended" : "Released"}{" "}
          {nums(formatDay(job.release.at))}
        </>
      ) : (
        "Released"
      );
    case "cancelled":
      return job.cancelledAt ? (
        <>Cancelled {nums(formatDay(job.cancelledAt))}</>
      ) : (
        "Cancelled"
      );
  }
}

function JobRow({ job }: { job: Job }) {
  return (
    <Table.Row id={job.id} href={`/maker/jobs/${job.id}`}>
      <Table.Cell>
        <div className="flex min-w-0 items-center gap-2">
          <span
            aria-hidden="true"
            className="size-10 shrink-0 rounded-xl border border-border"
            style={{ backgroundColor: job.lines[0]?.colour.hex }}
          />
          <span className="min-w-0">
            <span className="flex items-center gap-2">
              <span className="truncate font-medium">{job.title}</span>
              {job.unread > 0 && (
                <Chip size="sm" color="accent" variant="soft">
                  <Chip.Label className="tabular-nums">
                    {job.unread} unread
                  </Chip.Label>
                </Chip>
              )}
            </span>
            <span className="block font-mono text-muted text-sm tabular-nums">
              {job.id}
            </span>
          </span>
        </div>
      </Table.Cell>
      <Table.Cell>{spec(job)}</Table.Cell>
      <Table.Cell>
        <StatusChip status={job.status} />
      </Table.Cell>
      <Table.Cell>
        <span className="text-muted text-sm">
          <span className="block">{job.customer.name}</span>
          <span className="block">{when(job)}</span>
        </span>
      </Table.Cell>
    </Table.Row>
  );
}

/** Every job this owner accepted, grouped by stage. */
export async function JobGroups() {
  const groups = await listMyJobs();

  if (groups.length === 0) {
    return (
      <Card>
        <EmptyState>
          <EmptyState.Header>
            <EmptyState.Media variant="icon">
              <ClipboardList />
            </EmptyState.Media>
            <EmptyState.Title>No jobs yet</EmptyState.Title>
            <EmptyState.Description>
              Requests you accept show up here, from printing to handover.
            </EmptyState.Description>
          </EmptyState.Header>
          <EmptyState.Content>
            <NextLink href="/maker/requests" className={buttonVariants()}>
              Open requests
            </NextLink>
          </EmptyState.Content>
        </EmptyState>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {groups.map((group) => {
        const headingId = `group-${group.key}`;
        return (
          <section
            key={group.key}
            aria-labelledby={headingId}
            className="flex flex-col gap-4"
          >
            <h2
              id={headingId}
              className="flex items-center gap-2 font-semibold"
            >
              {group.title}
              <Chip size="sm" variant="soft">
                <Chip.Label className="tabular-nums">
                  {group.jobs.length}
                  <span className="sr-only">
                    {group.jobs.length === 1 ? " job" : " jobs"}
                  </span>
                </Chip.Label>
              </Chip>
            </h2>
            <Card className="gap-0 overflow-hidden p-0">
              <Table variant="secondary">
                <Table.ScrollContainer>
                  <Table.Content
                    aria-labelledby={headingId}
                    className="min-w-xl"
                  >
                    <Table.Header>
                      <Table.Column isRowHeader>Job</Table.Column>
                      <Table.Column>Models</Table.Column>
                      <Table.Column>Status</Table.Column>
                      <Table.Column>Customer</Table.Column>
                    </Table.Header>
                    <Table.Body>
                      {group.jobs.map((job) => (
                        <JobRow key={job.id} job={job} />
                      ))}
                    </Table.Body>
                  </Table.Content>
                </Table.ScrollContainer>
              </Table>
            </Card>
          </section>
        );
      })}
    </div>
  );
}
