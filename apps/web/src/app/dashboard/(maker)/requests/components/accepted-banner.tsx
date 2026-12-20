import { buttonVariants, Card, Chip } from "@heroui/react";
import type { Job } from "@web/lib/data/types";
import { formatDay, formatKm } from "@web/lib/format";
import { Check, FileText, User, Users, X } from "lucide-react";
import Link from "next/link";
import { MATERIAL_NAME, plural } from "./request-format";

/** "Accepted and cleared": shown on the inbox right after accepting a request. */
export function AcceptedBanner({
  job,
  clearedOwners,
  postalCode,
}: {
  job: Job;
  clearedOwners: number;
  postalCode: string;
}) {
  const { customer } = job;
  const jobHref = `/dashboard/jobs/${job.id}` as const;

  return (
    <Card role="status" aria-label="Accepted and cleared" className="gap-4">
      <div className="flex flex-wrap items-start gap-2">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-success-soft text-success-soft-foreground">
          <Check aria-hidden="true" className="size-4" />
        </span>
        <div className="min-w-0 grow basis-60">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-semibold text-lg">Accepted and cleared</h2>
            <Chip size="sm" variant="soft" className="font-mono">
              {job.id}
            </Chip>
          </div>
          <p className="text-sm text-muted">
            The whole order is yours: {job.title} ·{" "}
            <span className="tabular-nums">
              {plural(job.models, "model")} · {plural(job.pieces, "piece")}
            </span>
            . You said it's ready{" "}
            <span className="font-mono tabular-nums">
              {formatDay(job.readyOn)}
            </span>
            .
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href={`${jobHref}/chat`}
            className={buttonVariants({ variant: "outline" })}
          >
            Chat with {customer.name}
          </Link>
          <Link href={jobHref} className={buttonVariants()}>
            Open job
          </Link>
          <Link
            href="/dashboard/requests"
            aria-label="Close notification"
            className={buttonVariants({ variant: "ghost", isIconOnly: true })}
          >
            <X aria-hidden="true" />
          </Link>
        </div>
      </div>

      <div className="grid gap-6 border-separator border-t pt-4 text-sm md:grid-cols-3">
        <section>
          <h3 className="mb-2 font-medium text-muted text-sm">In this order</h3>
          <ul className="flex flex-col gap-2">
            {job.lines.map((line) => (
              <li key={line.id} className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="size-8 shrink-0 rounded-lg border border-border"
                  style={{ backgroundColor: line.colour.hex }}
                />
                <span className="min-w-0 grow">
                  <span className="block font-medium">{line.name}</span>
                  <span className="block text-muted text-sm">
                    {MATERIAL_NAME[line.material]} · {line.colour.name}
                  </span>
                </span>
                <span className="text-muted font-mono tabular-nums">
                  ×{line.quantity}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h3 className="mb-2 font-medium text-muted text-sm">What changed</h3>
          <ul className="flex flex-col gap-2 text-muted [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted">
            <li className="flex items-start gap-2">
              <User aria-hidden="true" />
              <span>
                Your customer is{" "}
                <span className="font-medium text-foreground">
                  {customer.name}
                </span>{" "}
                in {customer.area},{" "}
                <span className="font-mono tabular-nums">
                  {formatKm(customer.distanceKm)}
                </span>{" "}
                away. They can now see your postal code{" "}
                <span className="font-mono tabular-nums">{postalCode}</span> and
                chat with you.
              </span>
            </li>
            {clearedOwners > 0 && (
              <li className="flex items-start gap-2">
                <Users aria-hidden="true" />
                <span>
                  {clearedOwners === 1
                    ? "The other Maker was"
                    : `The ${clearedOwners} other Makers were`}{" "}
                  cleared. The request is gone from their Requests.
                </span>
              </li>
            )}
            <li className="flex items-start gap-2">
              <FileText aria-hidden="true" />
              <span>
                {job.fileCount === 0
                  ? "The model links are in the job. Get the files from each site."
                  : `${job.fileCount === 1 ? "The model file is" : `${job.lines.some((l) => l.sourceUrl) ? "The" : "All"} ${job.fileCount} model files are`} unlocked in the job.${job.lines.some((l) => l.sourceUrl) ? " Get the linked models from each site." : ""}`}
              </span>
            </li>
          </ul>
        </section>

        <section>
          <h3 className="mb-2 font-medium text-muted text-sm">Next steps</h3>
          <ol className="flex flex-col gap-2 text-muted">
            {[
              `Print ${job.pieces === 1 ? "the piece" : `all ${plural(job.pieces, "piece")}`}. Tick each model off in the job as you go.`,
              "Mark the order Ready only when everything is done.",
              `Hand over all pieces together. ${customer.name} shows one 4-digit collection code.`,
            ].map((step, i) => (
              <li key={step} className="flex items-start gap-2">
                <span className="flex size-5.5 shrink-0 items-center justify-center rounded-full bg-default font-mono text-foreground text-xs tabular-nums">
                  {i + 1}
                </span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </Card>
  );
}
