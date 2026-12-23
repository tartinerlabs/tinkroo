import { Alert, Avatar, Breadcrumbs, Card, Chip, Link } from "@heroui/react";
import { BlockButton } from "@web/components/block-button";
import { ChatThread } from "@web/components/chat-thread";
import { StatusChip } from "@web/components/status-chip";
import { markJobChatReadAction, sendChatMessageAction } from "@web/lib/actions";
import { getJob, getJobChat } from "@web/lib/data";
import { getOrderBlock } from "@web/lib/data/settings/privacy";
import type { Job, JobChat } from "@web/lib/data/types";
import { formatDateTime, formatDay, formatMinutes } from "@web/lib/format";
import { Check, Clock, Lock } from "lucide-react";
import NextLink from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { HandoverCard } from "../../components/handover-card";
import { JobStepper } from "../../components/job-stepper";

const Num = ({ children }: { children: ReactNode }) => (
  <span className="font-mono tabular-nums">{children}</span>
);

export async function JobChatView({
  params,
}: Pick<PageProps<"/maker/jobs/[id]/chat">, "params">) {
  const { id } = await params;
  const [job, chat, block] = await Promise.all([
    getJob(id),
    getJobChat(id),
    getOrderBlock(id),
  ]);
  if (!job || !chat) notFound();

  const ended = job.status === "released" || job.status === "cancelled";
  const isOpen = chat.state === "open" || chat.state === "ending";
  const canSend = isOpen && !block?.isBlocked;

  return (
    <>
      <Breadcrumbs className="mb-4">
        <Breadcrumbs.Item href="/maker/jobs">My jobs</Breadcrumbs.Item>
        <Breadcrumbs.Item href={`/maker/jobs/${job.id}`}>
          <span className="font-mono tabular-nums">{job.id}</span>
        </Breadcrumbs.Item>
        <Breadcrumbs.Item>Chat</Breadcrumbs.Item>
      </Breadcrumbs>

      <header className="mb-6 flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-semibold text-2xl">{job.title}</h1>
          <StatusChip status={job.status} />
        </div>
        <p className="text-muted text-sm">
          <Num>{job.models}</Num> {job.models === 1 ? "model" : "models"} ·{" "}
          <Num>{job.pieces}</Num> {job.pieces === 1 ? "piece" : "pieces"}
          {!ended && (
            <>
              {" "}
              · Accepted <Num>{formatDateTime(job.acceptedAt)}</Num>
            </>
          )}
        </p>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-3">
        <aside className="flex min-w-0 flex-col gap-6">
          {ended ? (
            <EndedCard job={job} chat={chat} />
          ) : (
            <>
              <SummaryCard job={job} />
              <ProgressCard job={job} />
              {job.status === "ready" && !job.handedOverAt && (
                <HandoverCard
                  jobId={job.id}
                  firstName={job.customer.firstName}
                  pieces={job.pieces}
                  isOpen
                />
              )}
              {job.status === "ready" && job.handedOverAt && (
                <Alert status="success">
                  <Alert.Indicator />
                  <Alert.Content>
                    <Alert.Title>
                      Handed over at{" "}
                      <Num>{formatDateTime(job.handedOverAt)}</Num>
                    </Alert.Title>
                    <Alert.Description>
                      Waiting for {job.customer.firstName} to confirm they
                      collected{" "}
                      {job.pieces === 1 ? (
                        "it"
                      ) : (
                        <>
                          all <Num>{job.pieces}</Num> pieces
                        </>
                      )}
                      .
                    </Alert.Description>
                  </Alert.Content>
                </Alert>
              )}
            </>
          )}
        </aside>

        <Card
          role="region"
          aria-labelledby="chat-heading"
          className="h-192 min-w-0 gap-0 overflow-hidden p-0 lg:col-span-2"
        >
          <Card.Header className="flex-row items-center gap-4 border-b border-separator px-6 py-4">
            <Avatar>
              <Avatar.Fallback>{chat.customer.initials}</Avatar.Fallback>
            </Avatar>
            <div className="min-w-0">
              <Card.Title id="chat-heading">
                Chat with {chat.customer.name}
              </Card.Title>
              <Card.Description>
                {chat.state === "read_only"
                  ? `Read-only · only you and ${chat.customer.firstName} can see this chat`
                  : `Only you and ${chat.customer.firstName} can see this chat`}
              </Card.Description>
            </div>
            {block ? (
              <BlockButton
                orderId={job.id}
                userId={block.userId}
                name={chat.customer.firstName}
                isBlocked={block.isBlocked}
              />
            ) : null}
          </Card.Header>

          <ChatBanner job={job} chat={chat} />

          <ChatThread
            threadId={job.id}
            send={sendChatMessageAction}
            markRead={markJobChatReadAction}
            messages={chat.messages}
            firstUnreadId={chat.firstUnreadId}
            otherName={chat.customer.firstName}
            canSend={canSend}
            readOnly={chat.state === "read_only"}
            emptyText={
              chat.state === "deleted"
                ? `Messages and photos were deleted${chat.deletesOn ? ` on ${formatDay(chat.deletesOn)}` : ""}.`
                : `No messages yet. Say hi to ${chat.customer.firstName}.`
            }
          />

          {!canSend && (
            <Card.Footer className="flex-wrap gap-x-4 gap-y-1 border-t border-separator px-6 pt-4 pb-4">
              <p className="flex items-center gap-2 font-medium">
                <Lock aria-hidden className="size-4 shrink-0" />
                {isOpen
                  ? `You blocked ${chat.customer.firstName}. Unblock them to send a message.`
                  : "Messages are closed for this order"}
              </p>
              {chat.state === "read_only" && (
                <p className="flex flex-wrap items-center gap-2 text-sm text-default-soft-foreground">
                  {chat.disputeOpen ? (
                    "Your report is open. We keep this chat until it's sorted."
                  ) : (
                    <>
                      Dispute about this job?
                      <Link isDisabled aria-describedby="report-soon">
                        Report it
                      </Link>
                      and we keep this chat until it's sorted.
                      <Chip id="report-soon" size="sm">
                        Coming soon
                      </Chip>
                    </>
                  )}
                </p>
              )}
            </Card.Footer>
          )}
        </Card>
      </div>
    </>
  );
}

/** The strip under the chat header: when this chat is deleted. */
function ChatBanner({ job, chat }: { job: Job; chat: JobChat }) {
  if (chat.state === "read_only") {
    const lead =
      job.status === "cancelled"
        ? `${chat.customer.firstName} cancelled this order.`
        : job.release?.unpaid
          ? `${chat.customer.firstName} didn't pay in 24 hours.`
          : job.release?.byCustomer
            ? `${chat.customer.firstName} declined your price.`
            : "You released this order.";
    return (
      <p className="flex shrink-0 items-center justify-center gap-2 border-b border-separator bg-default px-6 py-2 text-center text-sm text-default-soft-foreground">
        <Lock aria-hidden className="size-4 shrink-0" />
        <span>
          {lead}{" "}
          {chat.deletesOn ? (
            <>
              You can read this chat until{" "}
              <Num>{formatDay(chat.deletesOn)}</Num>, when it's deleted with its
              photos.
            </>
          ) : (
            "You can read this chat until the dispute is sorted."
          )}
        </span>
      </p>
    );
  }
  if (chat.state === "deleted") return null;
  return (
    <p className="flex shrink-0 items-center justify-center gap-2 border-b border-separator px-6 py-2 text-center text-sm text-muted">
      <Clock aria-hidden className="size-3.5 shrink-0" />
      {chat.state === "ending" && chat.deletesOn ? (
        <span>
          This chat and its photos are deleted on{" "}
          <Num>{formatDay(chat.deletesOn)}</Num>.
        </span>
      ) : (
        "Messages and photos are deleted 7 days after the order is complete."
      )}
    </p>
  );
}

function SummaryCard({ job }: { job: Job }) {
  const noted = job.lines.find((l) => l.note);
  return (
    <Card role="region" aria-labelledby="sum-heading">
      <Card.Header>
        <Card.Title id="sum-heading">
          Order <Num>{job.id}</Num>
        </Card.Title>
      </Card.Header>
      <Card.Content className="gap-4">
        <ul className="flex flex-col gap-4">
          {job.lines.map((line) => (
            <li key={line.id} className="flex items-center gap-2">
              <span
                aria-hidden
                className="size-9 shrink-0 rounded-lg border border-separator"
                style={{ backgroundColor: line.colour.hex }}
              />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium">{line.name}</div>
                <div className="text-sm text-muted">
                  {line.material.toUpperCase()} · {line.colour.name}
                </div>
              </div>
              <span className="text-sm">
                <Num>×{line.quantity}</Num>
              </span>
            </li>
          ))}
        </ul>
        {noted && (
          <p className="text-muted text-sm">
            <span className="font-medium text-foreground">
              {job.customer.firstName}'s note on the {noted.name.toLowerCase()}:
            </span>{" "}
            {noted.note}
          </p>
        )}
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted">Pieces</dt>
          <dd className="text-right">
            <Num>{job.pieces}</Num>
          </dd>
          {job.grams !== undefined && (
            <>
              <dt className="text-muted">Filament</dt>
              <dd className="text-right">
                <Num>≈ {job.grams} g</Num>
              </dd>
            </>
          )}
          {job.minutes !== undefined && (
            <>
              <dt className="text-muted">Print time</dt>
              <dd className="text-right">
                <Num>≈ {formatMinutes(job.minutes)}</Num>
              </dd>
            </>
          )}
          {(job.grams === undefined || job.minutes === undefined) &&
            job.lines.some((l) => l.sourceUrl) && (
              <>
                <dt className="text-muted">Estimates</dt>
                <dd className="text-right text-muted">Check the links</dd>
              </>
            )}
          <dt className="text-muted">Customer</dt>
          <dd className="text-right">{job.customer.name}</dd>
          {job.pickupWindow && (
            <>
              <dt className="text-muted">Pickup window</dt>
              <dd className="text-right">
                <Num>{job.pickupWindow}</Num>
              </dd>
            </>
          )}
        </dl>
        <NextLink
          href={`/maker/jobs/${job.id}`}
          className="link text-sm font-medium"
        >
          Full job details
        </NextLink>
      </Card.Content>
    </Card>
  );
}

function ProgressCard({ job }: { job: Job }) {
  return (
    <Card role="region" aria-labelledby="steps-heading">
      <Card.Header>
        <Card.Title id="steps-heading">Progress</Card.Title>
      </Card.Header>
      <Card.Content className="gap-4">
        <JobStepper steps={job.steps} orientation="vertical" />
        <div>
          <div className="mb-2 text-sm text-muted">
            Printed <Num>{job.printedLineIds.length}</Num> of{" "}
            <Num>{job.lines.length}</Num>{" "}
            {job.lines.length === 1 ? "model" : "models"}
          </div>
          <ul className="flex flex-col gap-1 text-sm">
            {job.lines.map((line) => {
              const printed = job.printedLineIds.includes(line.id);
              return (
                <li key={line.id} className="flex items-center gap-2">
                  {printed ? (
                    <Check
                      aria-label="Printed"
                      className="size-3.5 shrink-0 text-success"
                    />
                  ) : (
                    <span
                      role="img"
                      aria-label="Not printed yet"
                      className="size-3.5 shrink-0 rounded-full border-2 border-field-border"
                    />
                  )}
                  <span className="flex-1">{line.name}</span>
                  <span className="text-muted">
                    <Num>×{line.quantity}</Num>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </Card.Content>
    </Card>
  );
}

/** Released by this owner, or ended by the customer. */
function EndedCard({ job, chat }: { job: Job; chat: JobChat }) {
  const cancelled = job.status === "cancelled";
  const endedAt = cancelled ? job.cancelledAt : job.release?.at;
  return (
    <Card role="region" aria-labelledby="end-heading">
      <Card.Header>
        <Card.Title id="end-heading">
          {cancelled
            ? `${job.customer.firstName} cancelled this order`
            : job.release?.unpaid
              ? `${job.customer.firstName} didn't pay in 24 hours`
              : job.release?.byCustomer
                ? `${job.customer.firstName} declined your price`
                : "You released this order"}
        </Card.Title>
        <Card.Description>
          {cancelled
            ? "Stop printing. The order is closed and nothing is handed over."
            : `${job.customer.firstName} can choose new Makers. You won't be asked for this order again.`}
        </Card.Description>
      </Card.Header>
      <Card.Content className="gap-4">
        {!cancelled && job.release && !job.release.byCustomer && (
          <div className="flex flex-col gap-1 text-sm">
            <span className="text-muted">Your reason</span>
            {job.release.reason}
          </div>
        )}
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted">Customer</dt>
          <dd className="text-right">{job.customer.name}</dd>
          <dt className="text-muted">Accepted</dt>
          <dd className="text-right">
            <Num>{formatDateTime(job.acceptedAt)}</Num>
          </dd>
          {endedAt && (
            <>
              <dt className="text-muted">
                {cancelled
                  ? "Cancelled"
                  : job.release?.byCustomer
                    ? "Ended"
                    : "Released"}
              </dt>
              <dd className="text-right">
                <Num>{formatDateTime(endedAt)}</Num>
              </dd>
            </>
          )}
          <dt className="text-muted">Chat deleted</dt>
          <dd className="text-right">
            {chat.deletesOn ? (
              <Num>{formatDay(chat.deletesOn)}</Num>
            ) : (
              "Kept for the dispute"
            )}
          </dd>
        </dl>
      </Card.Content>
    </Card>
  );
}
