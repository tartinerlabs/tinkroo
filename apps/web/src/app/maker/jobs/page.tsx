import { Card } from "@heroui/react";
import { listMyJobs } from "@web/lib/data/orders/jobs";
import { formatDay } from "@web/lib/format";
import type { Metadata } from "next";
import NextLink from "next/link";
import { Suspense } from "react";
import { JobGroups } from "./components/job-groups";
import { JobGroupsSkeleton } from "./components/job-groups-skeleton";

export const metadata: Metadata = { title: "My jobs" };

export default function MyJobsPage() {
  return (
    <div className="flex flex-col gap-6 pt-6">
      <header className="flex flex-col gap-1">
        <h1 className="font-semibold text-2xl">My jobs</h1>
        <p className="text-muted text-sm">
          Requests you've accepted, from printing to handover.
        </p>
      </header>
      <div className="grid gap-6 2xl:grid-cols-3">
        <div className="min-w-0 2xl:col-span-2">
          <Suspense fallback={<JobGroupsSkeleton />}>
            <JobGroups />
          </Suspense>
        </div>
        <aside aria-label="Coming up" className="flex flex-col gap-6">
          <Suspense fallback={null}>
            <ComingUp />
          </Suspense>
          <Card>
            <Card.Header>
              <Card.Title>At handover</Card.Title>
              <Card.Description>
                Ask for the customer's{" "}
                <span className="font-mono tabular-nums">4</span>-digit pickup
                code and enter it on the job. That marks it handed over.
              </Card.Description>
            </Card.Header>
          </Card>
        </aside>
      </div>
    </div>
  );
}

/** Ready jobs waiting for pickup, then jobs due soonest. */
async function ComingUp() {
  const jobs = (await listMyJobs()).flatMap((g) => g.jobs);
  const pickups = jobs.filter((j) => j.status === "ready" && !j.handedOverAt);
  const due = jobs
    .filter((j) => j.status === "accepted" || j.status === "printing")
    .sort((a, b) => a.readyOn.localeCompare(b.readyOn));
  if (pickups.length === 0 && due.length === 0) return null;

  return (
    <Card>
      <Card.Content className="gap-6">
        {pickups.length > 0 && (
          <section className="flex flex-col gap-2">
            <Card.Title>Waiting for pickup</Card.Title>
            {pickups.map((job) => (
              <NextLink
                key={job.id}
                href={`/maker/jobs/${job.id}`}
                className="flex flex-col text-foreground text-sm no-underline hover:underline"
              >
                <span className="truncate font-medium">{job.title}</span>
                <span className="text-muted">
                  {job.customer.firstName}
                  {job.pickupWindow ? (
                    <>
                      {" · "}
                      <span className="font-mono tabular-nums">
                        {job.pickupWindow}
                      </span>
                    </>
                  ) : null}
                </span>
              </NextLink>
            ))}
          </section>
        )}
        {due.length > 0 && (
          <section className="flex flex-col gap-2">
            <Card.Title>Due next</Card.Title>
            {due.map((job) => (
              <NextLink
                key={job.id}
                href={`/maker/jobs/${job.id}`}
                className="flex items-center justify-between gap-2 text-foreground text-sm no-underline hover:underline"
              >
                <span className="truncate font-medium">{job.title}</span>
                <span className="shrink-0 font-mono text-muted tabular-nums">
                  {formatDay(job.readyOn)}
                </span>
              </NextLink>
            ))}
          </section>
        )}
      </Card.Content>
    </Card>
  );
}
