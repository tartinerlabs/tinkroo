import { Alert, Breadcrumbs, Card } from "@heroui/react";
import { StatusChip } from "@web/components/status-chip";
import { getJob, getOwnerProfile, getPickupWindowOptions } from "@web/lib/data";
import { MAKER_COMMISSION_PERCENT } from "@web/lib/data/mock-store";
import type { Job } from "@web/lib/data/types";
import { formatDateTime, formatDay, formatSgd } from "@web/lib/format";
import { notFound } from "next/navigation";
import { ChangePickupForm } from "./change-pickup-form";
import { CustomerCard } from "./customer-card";
import { FilesCard } from "./files-card";
import { HandoverCard } from "./handover-card";
import { JobStepper } from "./job-stepper";
import { LinesCard } from "./lines-card";
import { MarkReadyForm } from "./mark-ready-form";
import { PrintedChecklist } from "./printed-checklist";
import { ReleaseJob } from "./release-job";
import { StartPrintingButton } from "./start-printing-button";

const nums = (text: string) => (
  <span className="font-mono tabular-nums">{text}</span>
);

/** Steps, the printed checklist and the next step for a job still running. */
async function StatusCard({ job }: { job: Job }) {
  const { customer } = job;
  const inProgress = job.status === "accepted" || job.status === "printing";
  const waitingPickup =
    job.status === "ready" && !job.handedOverAt && !!job.pickupWindow;
  const [profile, windows] =
    job.status === "printing"
      ? await Promise.all([getOwnerProfile(), getPickupWindowOptions()])
      : [null, waitingPickup ? await getPickupWindowOptions() : []];
  const modelsLeft = job.lines.filter(
    (l) => !job.printedLineIds.includes(l.id),
  ).length;

  return (
    <Card role="region" aria-labelledby="status-heading">
      <Card.Header>
        <Card.Title id="status-heading" tabIndex={-1}>
          Status
        </Card.Title>
      </Card.Header>
      <Card.Content className="gap-4">
        <JobStepper steps={job.steps} />

        {inProgress && job.readyOn && (
          <p className="text-sm text-muted">
            You told {customer.firstName} it would be ready by{" "}
            {nums(formatDay(job.readyOn))}.
          </p>
        )}
        {job.quote && (
          <div className="text-sm">
            Your total: {nums(formatSgd(job.quote.totalCents))}
            <p className="text-muted">
              You get{" "}
              {nums(
                formatSgd(
                  job.quote.totalCents -
                    Math.round(
                      (job.quote.totalCents * MAKER_COMMISSION_PERCENT) / 100,
                    ),
                ),
              )}{" "}
              after Tinkroo&apos;s {MAKER_COMMISSION_PERCENT}% fee.
            </p>
            {job.quote.note && (
              <p className="mt-1 text-sm text-muted">
                Your note to the customer: {job.quote.note}
              </p>
            )}
          </div>
        )}
        {job.status === "accepted" &&
          (job.paidAt ? (
            <>
              <p className="text-sm text-muted">
                {customer.firstName} paid {nums(formatDateTime(job.paidAt))}.
              </p>
              <StartPrintingButton jobId={job.id} />
            </>
          ) : (
            <Alert status="warning">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Title>
                  Waiting for {customer.firstName} to pay
                </Alert.Title>
                <Alert.Description>
                  You can start printing once they&apos;ve paid.
                  {job.payBy && (
                    <>
                      {" "}
                      They have until {nums(formatDateTime(job.payBy))}. If they
                      don&apos;t pay, the order goes back to them.
                    </>
                  )}
                </Alert.Description>
              </Alert.Content>
            </Alert>
          ))}
        {inProgress && (
          <PrintedChecklist
            jobId={job.id}
            lines={job.lines}
            printedLineIds={job.printedLineIds}
          />
        )}
        {profile && (
          <MarkReadyForm
            jobId={job.id}
            windows={windows}
            postalCode={profile.postalCode}
            customerName={customer.firstName}
            modelCount={job.models}
            modelsLeft={modelsLeft}
          />
        )}

        {waitingPickup && job.pickupWindow && (
          <>
            <p className="text-sm text-default-soft-foreground">
              Ready to collect. {customer.firstName} has your pickup window,{" "}
              {nums(job.pickupWindow)}.
            </p>
            <ChangePickupForm
              jobId={job.id}
              windows={windows}
              currentWindow={job.pickupWindow}
              customerName={customer.firstName}
            />
          </>
        )}
        {job.status === "ready" && job.handedOverAt && (
          <Alert status="success">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>
                Handed over at {nums(formatDateTime(job.handedOverAt))}
              </Alert.Title>
              <Alert.Description>
                Waiting for {customer.firstName} to confirm they collected{" "}
                {job.pieces === 1 ? (
                  "it"
                ) : (
                  <>all {nums(String(job.pieces))} pieces</>
                )}
                .
              </Alert.Description>
            </Alert.Content>
          </Alert>
        )}
        {job.status === "collected" && job.collectedAt && (
          <p className="text-sm text-default-soft-foreground">
            {customer.firstName} confirmed collection on{" "}
            {nums(formatDateTime(job.collectedAt))}.
          </p>
        )}
      </Card.Content>
    </Card>
  );
}

/** Released by this owner, or ended by the customer: the order is closed for them. */
function EndedCard({ job }: { job: Job }) {
  const { customer } = job;
  const isReleased = job.status === "released";
  const endedAt = isReleased ? job.release?.at : job.cancelledAt;

  return (
    <Card role="region" aria-labelledby="status-heading">
      <Card.Header>
        <Card.Title id="status-heading" tabIndex={-1}>
          {isReleased
            ? job.release?.unpaid
              ? `${customer.firstName} didn't pay in 24 hours`
              : job.release?.byCustomer
                ? `${customer.firstName} declined your price`
                : "You released this order"
            : `${customer.firstName} cancelled this order`}
        </Card.Title>
        <Card.Description>
          {isReleased
            ? `${customer.firstName} can choose new Makers. You won't be asked for this order again.`
            : "Stop printing. The order is closed and nothing is handed over."}
        </Card.Description>
      </Card.Header>
      <Card.Content className="gap-4">
        {isReleased && job.release && !job.release.byCustomer && (
          <div className="flex flex-col gap-1 text-sm">
            <span className="text-muted">Your reason</span>
            {job.release.reason}
          </div>
        )}
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted">Customer</dt>
          <dd className="text-right">{customer.name}</dd>
          <dt className="text-muted">Accepted</dt>
          <dd className="text-right">{nums(formatDateTime(job.acceptedAt))}</dd>
          {endedAt && (
            <>
              <dt className="text-muted">
                {!isReleased
                  ? "Cancelled"
                  : job.release?.byCustomer
                    ? "Ended"
                    : "Released"}
              </dt>
              <dd className="text-right">{nums(formatDateTime(endedAt))}</dd>
            </>
          )}
          <dt className="text-muted">Chat deleted</dt>
          <dd className="text-right">
            {job.chatDeletesOn
              ? nums(formatDay(job.chatDeletesOn))
              : "Kept for the dispute"}
          </dd>
        </dl>
      </Card.Content>
    </Card>
  );
}

/** One accepted order, from the owner's side. */
export async function JobDetail({
  params,
}: Pick<PageProps<"/maker/jobs/[id]">, "params">) {
  const { id } = await params;
  const job = await getJob(id);
  if (!job) notFound();

  const ended = job.status === "released" || job.status === "cancelled";
  const inProgress = job.status === "accepted" || job.status === "printing";

  return (
    <div>
      <Breadcrumbs className="mb-4">
        <Breadcrumbs.Item href="/maker/jobs">My jobs</Breadcrumbs.Item>
        <Breadcrumbs.Item>
          <span className="font-mono tabular-nums">{job.id}</span>
        </Breadcrumbs.Item>
      </Breadcrumbs>

      <header className="mb-6 flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-semibold text-2xl">{job.title}</h1>
          <StatusChip status={job.status} />
        </div>
        <p className="text-muted text-sm">
          {nums(String(job.models))} {job.models === 1 ? "model" : "models"} ·{" "}
          {nums(String(job.pieces))} {job.pieces === 1 ? "piece" : "pieces"} ·
          Accepted {nums(formatDateTime(job.acceptedAt))}
        </p>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-2">
          <LinesCard job={job} />
          {/* Files stay with the owner only while the order is theirs */}
          {!ended && (
            <FilesCard jobId={job.id} files={job.files} lines={job.lines} />
          )}
        </div>

        {/* Next step first on narrow screens, beside the order on wide ones */}
        <div className="order-first flex min-w-0 flex-col gap-6 lg:order-none">
          {ended ? <EndedCard job={job} /> : <StatusCard job={job} />}
          {(inProgress || (job.status === "ready" && !job.handedOverAt)) && (
            <HandoverCard
              jobId={job.id}
              firstName={job.customer.firstName}
              pieces={job.pieces}
              isOpen={job.status === "ready"}
            />
          )}
          <CustomerCard job={job} />
          {inProgress && (
            <ReleaseJob
              jobId={job.id}
              models={job.models}
              firstName={job.customer.firstName}
              isPaid={Boolean(job.paidAt)}
            />
          )}
        </div>
      </div>
    </div>
  );
}
