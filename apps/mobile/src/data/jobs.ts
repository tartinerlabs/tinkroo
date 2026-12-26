import { plural, sgd, weekdayDay, weekdayDayTime } from "@mobile/data/orders";
import { MAKER_COMMISSION_PERCENT } from "@web/lib/data/mock-store";
import type { Job, MaterialId, Request } from "@web/lib/data/types";
import { jobEnding } from "@web/lib/format";

// The text the Maker screens show for requests and jobs, as the web words it.

export { plural, sgd };

/** "PLA", "PA-CF" */
export const materialName = (id: MaterialId) => id.toUpperCase();

/** "You get S$ 38.00 after Tinkroo's 5% fee", rounded as the payment does. */
export const youGet = (totalCents: number) =>
  `You get ${sgd(totalCents - Math.round((totalCents * MAKER_COMMISSION_PERCENT) / 100))} after Tinkroo's ${MAKER_COMMISSION_PERCENT}% fee`;

/** "1.9 km" */
export const km = (n: number) => `${n.toFixed(1)} km`;

/** "3 h 20 min", "7 h", "45 min" */
export function duration(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** "82 × 64 × 96 mm" */
export const dimensions = ([w, d, h]: [number, number, number]) =>
  `${w} × ${d} × ${h} mm`;

/** "Tue 9 Dec", for a YYYY-MM-DD date or a time. */
export const dayLabel = (isoDate: string) =>
  weekdayDay(isoDate.length === 10 ? `${isoDate}T12:00:00+08:00` : isoDate);

/** "Tue 9 Dec, 06:40" */
export const dateTime = weekdayDayTime;

/** "PLA · Grey · ×4" for one model, "3 models · 9 pieces · PLA and PETG" for several. */
export function requestSpec(r: Pick<Request, "lines" | "models" | "pieces">) {
  if (r.models === 1 && r.lines[0]) {
    const [line] = r.lines;
    return `${materialName(line.material)} · ${line.colour.name} · ×${line.quantity}`;
  }
  const materials = [...new Set(r.lines.map((l) => materialName(l.material)))];
  const list =
    materials.length > 1
      ? `${materials.slice(0, -1).join(", ")} and ${materials.at(-1)}`
      : materials[0];
  return `${plural(r.models, "model")} · ${plural(r.pieces, "piece")} · ${list}`;
}

/** "Sent to you and 2 others" */
export const sentTo = (otherOwners: number) =>
  otherOwners === 0
    ? "Sent to you only"
    : `Sent to you and ${plural(otherOwners, "other")}`;

/** "Expires in 21 h"; soon when under 12 h. */
export function expiresIn(expiresAt: string) {
  const minutes = Math.max(
    0,
    Math.floor((Date.parse(expiresAt) - Date.now()) / 60_000),
  );
  const text =
    minutes >= 60
      ? `Expires in ${Math.floor(minutes / 60)} h`
      : `Expires in ${minutes} min`;
  return { text, soon: minutes < 12 * 60 };
}

/** Why a request can't be accepted any more, as a title and a line under it. */
export function closedText(r: Request): [string, string] {
  if (r.state === "accepted")
    return ["You accepted this request", "It's in your jobs now."];
  if (r.state === "declined")
    return [
      "You declined this request",
      "The customer can still get it from the other Makers they asked.",
    ];
  if (r.state === "expired")
    return [
      "This request expired",
      "No one accepted it in 24 hours. The customer can choose again.",
    ];
  if (r.clearedBy === "customer_cancelled")
    return [
      "The customer cancelled this order",
      "It's no longer open. Nothing changes for you.",
    ];
  if (r.state === "cleared" && (r.clearedBy ?? "other_owner") === "other_owner")
    return [
      "Another Maker accepted this first",
      "It's no longer open. Nothing changes for you.",
    ];
  // A state or reason from a newer server that this version doesn't know.
  return ["This request is closed", "You can't accept it any more."];
}

const RELEASE_CAUSES: Record<NonNullable<Job["release"]>["cause"], true> = {
  makerReleased: true,
  priceDeclined: true,
  notPaid: true,
};

/** How a job ended. A newer server may send a cause this version doesn't know. */
export const howJobEnded = (job: Pick<Job, "release" | "customer">) =>
  job.release && !RELEASE_CAUSES[job.release.cause]
    ? { title: "This order ended", label: "Ended" }
    : jobEnding(job);

const JOB_STATUS_LABEL: Record<Job["status"], string> = {
  accepted: "Accepted",
  printing: "Printing",
  ready: "Ready to collect",
  collected: "Collected",
  released: "Released",
  cancelled: "Cancelled",
};

/** A newer server may send a status this version doesn't know. */
export const jobStatusName = (status: Job["status"]) =>
  JOB_STATUS_LABEL[status] ?? "Updated";

/** The status, saying whether an accepted job is paid and can start. */
export function jobStatusLabel(job: Job) {
  if (job.status !== "accepted") return jobStatusName(job.status);
  return job.paidAt ? "Paid, ready to start" : "Waiting for payment";
}

/** One model's material, colour and quantity, or the counts for several. */
export function jobSpec(job: Job) {
  const [line] = job.lines;
  if (job.lines.length === 1 && line)
    return `${materialName(line.material)} · ${line.colour.name} · ×${line.quantity}`;
  return `${plural(job.models, "model")} · ${plural(job.pieces, "piece")}`;
}

/** The time that matters at each stage. */
export function jobWhen(job: Job) {
  switch (job.status) {
    case "ready":
      if (job.handedOverAt) return `Handed over ${dateTime(job.handedOverAt)}`;
      return job.pickupWindow ?? "Ready";
    case "printing":
      return job.printingAt
        ? `Started ${dateTime(job.printingAt)}`
        : "Printing";
    case "accepted":
      return job.readyOn ? `Ready by ${dayLabel(job.readyOn)}` : "Accepted";
    case "collected":
      return job.collectedAt ? dayLabel(job.collectedAt) : "Collected";
    case "released":
      return job.release
        ? `${howJobEnded(job).label} ${dayLabel(job.release.at)}`
        : "Released";
    case "cancelled":
      return job.cancelledAt
        ? `Cancelled ${dayLabel(job.cancelledAt)}`
        : "Cancelled";
    default:
      // A status from a newer server that this version doesn't know.
      return `Accepted ${dayLabel((job as Job).acceptedAt)}`;
  }
}
