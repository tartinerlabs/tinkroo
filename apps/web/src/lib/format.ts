import type {
  Job,
  Order,
  OrderStatus,
  RatingTag,
  ReleaseCause,
  ReportReason,
} from "@web/lib/data/types";
import type { PayoutAccount } from "@web/lib/payouts";

const SG = "Asia/Singapore";

/** "Sun 7 Dec, 10:14" (en-SG puts a comma after the weekday; dropped to match the design) */
export function formatDateTime(iso: string) {
  return new Intl.DateTimeFormat("en-SG", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: SG,
  })
    .format(new Date(iso))
    .replace(",", "");
}

/** "Tue 9 Dec" */
export function formatDay(isoDate: string) {
  return new Intl.DateTimeFormat("en-SG", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: SG,
  })
    .format(
      new Date(isoDate.length === 10 ? `${isoDate}T12:00:00+08:00` : isoDate),
    )
    .replace(",", "");
}

/** "18 Dec 2026" */
export function formatDate(iso: string) {
  return new Intl.DateTimeFormat("en-SG", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: SG,
  }).format(new Date(iso));
}

/** "December 2026", from "2026-12" */
export function formatMonth(month: string) {
  return new Intl.DateTimeFormat("en-SG", {
    month: "long",
    year: "numeric",
    timeZone: SG,
  }).format(new Date(`${month}-01T12:00:00+08:00`));
}

/** "2.4 MB" */
export function formatBytes(bytes: number) {
  // From here up, whole kilobytes would round to "1000 KB"
  if (bytes >= 999_500) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  if (bytes >= 1000) return `${Math.round(bytes / 1000)} KB`;
  return `${bytes} B`;
}

/** "82 × 64 × 96 mm" */
export function formatDimensions([w, d, h]: [number, number, number]) {
  return `${w} × ${d} × ${h} mm`;
}

/** "S$ 12.50" (en-SG writes S$ as "$", so the prefix is added by hand) */
export function formatSgd(cents: number) {
  return `S$ ${(cents / 100).toLocaleString("en-SG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** "3 h 20 min", "7 h", "45 min" */
export function formatMinutes(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** A Maker's balance: when it's paid out, or why it isn't. */
export function balanceText({ nextPayout, balanceCents }: PayoutAccount) {
  if (nextPayout)
    return `Next payout ${formatSgd(nextPayout.cents)} on ${formatDay(nextPayout.arrivesAt)}`;
  if (balanceCents > 0) return `${formatSgd(balanceCents)} waiting to be paid`;
  if (balanceCents < 0)
    return `${formatSgd(-balanceCents)} comes off your next earnings, after a refund`;
  return "Nothing waiting to be paid";
}

export const REPORT_LABEL: Record<ReportReason, string> = {
  wrong_print: "Print doesn't match what I ordered",
  broken_or_missing: "Broken or missing pieces",
  no_show: "Maker didn't turn up",
  other: "Something else",
};

/** Quick tags on the rating form, in order. */
export const RATING_TAG_LABELS: { id: RatingTag; label: string }[] = [
  { id: "clean", label: "Clean prints" },
  { id: "on-time", label: "On time" },
  { id: "easy-pickup", label: "Easy pickup" },
  { id: "quick-replies", label: "Quick replies" },
  { id: "well-packed", label: "Well packed" },
];

export const STATUS_LABEL: Record<OrderStatus, string> = {
  requested: "Requested",
  expired: "Expired",
  released: "Released",
  accepted: "Accepted",
  printing: "Printing",
  ready: "Ready to collect",
  collected: "Collected",
  cancelled: "Cancelled",
};

/** What the customer sees: an expired or released order waits on them. */
export const CUSTOMER_STATUS_LABEL: Record<OrderStatus, string> = {
  ...STATUS_LABEL,
  expired: "Not accepted",
  released: "Choose again",
};

export const isActive = (o: Pick<Order, "status">) =>
  o.status !== "collected" && o.status !== "cancelled";

/** "1.9 km" */
export function formatKm(km: number) {
  return `${km.toFixed(1)} km`;
}

/** Model sites a customer can send a link from, by host. */
const MODEL_SITES: Record<string, string> = {
  "www.printables.com": "Printables",
  "makerworld.com": "MakerWorld",
  "www.thingiverse.com": "Thingiverse",
};

/** "Printables" for a model link, or "the model site" for any other link. */
export function modelSite(url: string) {
  try {
    return MODEL_SITES[new URL(url).host] ?? "the model site";
  } catch {
    return "the model site";
  }
}

type JobEnding = { title: string; label: string };

const JOB_ENDING: Record<
  ReleaseCause | "cancelled" | "unknown",
  (customer: string) => JobEnding
> = {
  // A newer server can send a cause this version of the app doesn't know
  unknown: () => ({ title: "This order ended", label: "Ended" }),
  cancelled: (customer) => ({
    title: `${customer} cancelled this order`,
    label: "Cancelled",
  }),
  makerReleased: () => ({
    title: "You released this order",
    label: "Released",
  }),
  priceDeclined: (customer) => ({
    title: `${customer} declined your price`,
    label: "Ended",
  }),
  notPaid: (customer) => ({
    title: `${customer} didn't pay in 24 hours`,
    label: "Ended",
  }),
};

/** How a job that's over ended, as its Maker reads it. */
export const jobEnding = ({
  release,
  customer,
}: Pick<Job, "release" | "customer">) =>
  (JOB_ENDING[release?.cause ?? "cancelled"] ?? JOB_ENDING.unknown)(
    customer.firstName,
  );
