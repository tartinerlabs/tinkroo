import { linePhotos, MAX_OWNERS_AGAIN, models } from "@mobile/data/mock";
import type {
  ChatMessage,
  Material,
  Order,
  Owner,
  SavedModel,
} from "@mobile/data/types";
import type {
  Order as ApiOrder,
  OrderChat as ApiOrderChat,
  OrderStatus as ApiStatus,
  Maker,
  ReleaseCause,
} from "@web/lib/data/types";

// Turns the API's orders into the app's Order, with the text the screens show.

/** Whether a customer can still cancel: only before a Maker has the order. */
export const canCancel = ({ status }: Pick<Order, "status">) =>
  ["requested", "expired", "released"].includes(status);

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/** Singapore time (UTC+8, no daylight saving), read with the UTC getters. */
const sg = (iso: string) => new Date(Date.parse(iso) + 8 * 3_600_000);
const pad = (n: number) => String(n).padStart(2, "0");

/** "9 Dec" */
export const day = (iso: string) => {
  const d = sg(iso);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
};
/** "07:02" */
const time = (iso: string) => {
  const d = sg(iso);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
};
/** "Tue 9 Dec" */
export const weekdayDay = (iso: string) =>
  `${DAYS[sg(iso).getUTCDay()]} ${day(iso)}`;
/** "Tue 9 Dec, 06:40" */
export const weekdayDayTime = (iso: string) =>
  `${weekdayDay(iso)}, ${time(iso)}`;
/** "9 Dec, 06:40" */
const dayTime = (iso: string) => `${day(iso)}, ${time(iso)}`;
/** "3:12 pm" */
const clock = (iso: string) => {
  const d = sg(iso);
  const h = d.getUTCHours();
  return `${h % 12 || 12}:${pad(d.getUTCMinutes())} ${h < 12 ? "am" : "pm"}`;
};
/** "15 Dec 2026, 3:12 pm" */
export const fullDayClock = (iso: string) =>
  `${day(iso)} ${sg(iso).getUTCFullYear()}, ${clock(iso)}`;
/** "Today, 3:12 pm", "Tomorrow, 6 pm" or "15 Dec, 3:12 pm" */
const relativeDayClock = (iso: string) => {
  const today = day(new Date().toISOString());
  const tomorrow = day(new Date(Date.now() + 86_400_000).toISOString());
  const label =
    day(iso) === today
      ? "Today"
      : day(iso) === tomorrow
        ? "Tomorrow"
        : day(iso);
  return `${label}, ${clock(iso).replace(":00 ", " ")}`;
};

// A newer server may send values this version doesn't know, so every lookup by
// one of its lists has a neutral answer for the rest.

export const PAYMENT_METHOD = {
  apple_pay: "Apple Pay",
  google_pay: "Google Pay",
  card: "card",
} as const;
/** "7 Dec 10:12", for chat messages. */
const messageTime = (iso: string) => `${day(iso)} ${time(iso)}`;

const isToday = (iso: string) =>
  day(iso) === day(new Date().toISOString()) &&
  sg(iso).getUTCFullYear() === sg(new Date().toISOString()).getUTCFullYear();

export const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? "" : "s"}`;

/** "Jun Hao T." -> "Jun Hao" */
export const firstName = (name: string) => name.replace(/\s+\S\.$/, "");

/** "S$ 12.50", from whole cents. */
export const sgd = (cents: number) =>
  `S$ ${(cents / 100).toLocaleString("en-SG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const material = (id: string) => id.toUpperCase() as Material;

/** "Jun 2026" */
const monthYear = (iso: string) => {
  const d = sg(iso);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};

/** "about 1 km": whole km only, so it can't pinpoint a home. */
export const toOwner = (maker: Maker): Owner => ({
  id: maker.id,
  name: maker.name,
  initials: maker.initials,
  area: maker.area,
  distance: `about ${Math.max(1, Math.round(maker.distanceKm))} km`,
  printer: maker.printer,
  prints: maker.printsDone,
  areaCenter: maker.areaCenter,
  displayName: maker.displayName,
  yearsExperience: maker.yearsExperience,
  hours: maker.hours,
  printers: maker.printers.map((p) => ({
    name: p.brand === "Other" ? p.model : `${p.brand} ${p.model}`,
    size: `${p.buildVolumeMm.join(" × ")} mm`,
  })),
  stock: maker.stock.map((s) => ({
    material: material(s.material),
    colours: s.colours,
  })),
  makerSince: monthYear(maker.makerSince),
});

const STEPS = ["Accepted", "Printing", "Ready to collect", "Collected"];

/** When the order reached a status, from its events. */
const lastEvent = (order: ApiOrder, status: ApiStatus) =>
  order.events.filter((e) => e.status === status).at(-1)?.at;

const RELEASED_STEP: Record<ReleaseCause, (maker: string) => string> = {
  makerReleased: (maker) => `${maker} accepted, then couldn’t print it`,
  priceDeclined: (maker) => `You declined ${maker}’s price`,
  notPaid: () => "You didn’t pay in 24 h",
};

function timeline(order: ApiOrder): Order["timeline"] {
  const requested = order.events[0]?.at ?? order.createdAt;
  const ownerName = order.owner ? firstName(order.owner.name) : undefined;
  const after = [
    {
      label: ownerName ? `Accepted by ${ownerName}` : STEPS[0],
      date: order.acceptedAt && day(order.acceptedAt),
    },
    { label: "Paid", date: order.payment && day(order.payment.at) },
    { label: STEPS[1], date: order.printingAt && day(order.printingAt) },
    { label: STEPS[2], date: order.readyAt && day(order.readyAt) },
    { label: STEPS[3], date: order.collectedAt && dayTime(order.collectedAt) },
  ];

  // A first request, still open or taken by an owner.
  const ended = order.status === "expired" || order.status === "released";
  if (order.round === 1 && !ended)
    return [
      {
        label: "Requested",
        date:
          order.status === "requested" ? dayTime(requested) : day(requested),
      },
      ...after,
    ];

  // Expired or released: the round that ended, then choosing again.
  const expiredAt = lastEvent(order, "expired");
  const releasedAt = lastEvent(order, "released");
  const releasedLast =
    !!releasedAt &&
    (!expiredAt || Date.parse(releasedAt) > Date.parse(expiredAt));
  const endedStep = releasedLast
    ? {
        label:
          RELEASED_STEP[order.release?.cause ?? "makerReleased"]?.(
            firstName(order.release?.ownerName ?? ""),
          ) ?? "Your order came back to you",
        date: day(releasedAt),
      }
    : {
        label: "No one accepted in 24 h",
        date: expiredAt && dayTime(expiredAt),
      };
  const again = ended
    ? { label: "Choose new Makers" }
    : {
        label: "Sent to new Makers",
        date: order.sentAt && dayTime(order.sentAt),
      };
  return [
    { label: "Requested", date: day(requested) },
    endedStep,
    again,
    ...after,
  ];
}

const RELEASED_SUMMARY: Record<ReleaseCause, (maker: string) => string> = {
  makerReleased: (maker) => `${maker} can’t print it`,
  priceDeclined: () => "You declined the price",
  notPaid: () => "Not paid in time",
};

function summary(
  order: ApiOrder,
  lines: Order["lines"],
  candidates: number,
  releasedBy?: string,
) {
  const counts = `${plural(order.models, "model")} · ${plural(order.pieces, "piece")}`;
  switch (order.status) {
    case "requested": {
      const hours = hoursLeft(order.expiresAt);
      return `${counts} · Sent to ${plural(candidates, "Maker")} · ${hours} h left`;
    }
    case "expired":
      return `${counts} · No one accepted, choose again`;
    case "released":
      return `${counts} · ${RELEASED_SUMMARY[order.release?.cause ?? "makerReleased"]?.(releasedBy ?? "Your Maker") ?? "It came back to you"}, choose again`;
    case "collected":
      return `${counts} · ${order.collectedAt ? day(order.collectedAt) : ""}`;
    default: {
      // Accepted or printing: who has it and when it will be ready.
      const readyBy =
        order.status !== "ready" && order.expectedReadyOn
          ? weekdayDay(order.expectedReadyOn)
          : undefined;
      const [line] = lines;
      const what =
        lines.length === 1
          ? `${line.material} · ${line.colour} · ×${line.qty}`
          : counts;
      // Only a status this version doesn't know can be without a Maker here.
      if (!order.owner) return what;
      const owner = readyBy
        ? `${firstName(order.owner.name)}, ready ${readyBy}`
        : `${order.owner.name}, ${order.owner.area}`;
      return `${what} · ${owner}`;
    }
  }
}

/** Whole hours left on a request, rounded up. */
const hoursLeft = (expiresAt?: string) =>
  expiresAt
    ? Math.max(0, Math.ceil((Date.parse(expiresAt) - Date.now()) / 3_600_000))
    : 0;

/**
 * Cancelled orders are dropped: the app doesn't list them. `saved` is the
 * customer's Saved list, used to match each line back to its model.
 */
export function toAppOrder(order: ApiOrder, saved: SavedModel[]): Order | null {
  if (order.status === "cancelled") return null;
  const status = order.status;
  const known = [...saved, ...models];

  const lines: Order["lines"] = order.lines.map((line) => {
    // A linked line matches by its link; other lines by name, among models
    // without a link, so a saved link can't take over a sample's line.
    const model = line.sourceUrl
      ? known.find((m) => m.url === line.sourceUrl)
      : known.find((m) => !m.url && m.name === line.name);
    return {
      modelId: model?.id,
      name: line.name,
      material: material(line.material),
      colour: line.colour.name,
      hex: line.colour.hex,
      image:
        model?.image ?? (line.sourceUrl ? undefined : linePhotos[line.name]),
      size: line.sizeMm ? `${line.sizeMm.join(" × ")} mm` : undefined,
      url: line.sourceUrl,
      qty: line.quantity,
    };
  });
  // Totals only when every line has estimates; linked models have none.
  const hasEstimates = order.lines.every(
    (line) => line.grams != null && line.minutes != null,
  );

  const candidates =
    status === "requested"
      ? order.candidates.flatMap((c) =>
          c.state === "waiting" || c.state === "declined"
            ? [{ owner: toOwner(c.maker), state: c.state, note: c.note }]
            : [],
        )
      : undefined;

  // The owner's name for "released" copy, while the last round ended that way.
  const releasedAt = lastEvent(order, "released");
  const expiredAt = lastEvent(order, "expired");
  const releasedLast =
    !!releasedAt &&
    (!expiredAt || Date.parse(releasedAt) > Date.parse(expiredAt));
  const releasedBy =
    order.release && releasedLast
      ? firstName(order.release.ownerName)
      : undefined;
  const showRelease =
    status === "released" || (status === "requested" && order.round > 1);

  const owner =
    order.owner && status !== "requested"
      ? {
          id: order.owner.id,
          name: order.owner.name,
          initials: order.owner.initials,
          area: order.owner.area,
          distance: "",
          printer: order.owner.printer,
          prints: order.owner.printsDone,
          postalCode: order.pickup?.postalCode,
        }
      : undefined;

  return {
    id: order.id,
    code: order.id,
    title: order.title,
    status,
    lines,
    grams: hasEstimates ? order.grams : undefined,
    minutes: hasEstimates ? order.minutes : undefined,
    candidates,
    sentAt:
      order.sentAt &&
      (isToday(order.sentAt)
        ? `today at ${time(order.sentAt)}`
        : weekdayDayTime(order.sentAt)),
    expiresIn: `${hoursLeft(order.expiresAt)} h`,
    expiresAt: order.expiresAt && weekdayDayTime(order.expiresAt),
    owner,
    pickup:
      order.collectionCode || order.pickup
        ? {
            window: order.pickup?.window,
            collectionCode: order.collectionCode,
          }
        : undefined,
    releasedBy: showRelease ? releasedBy : undefined,
    releaseReason:
      showRelease && releasedBy ? order.release?.reason : undefined,
    releasedAt:
      showRelease && releasedBy && releasedAt
        ? weekdayDayTime(releasedAt)
        : undefined,
    expiredAt: expiredAt && weekdayDayTime(expiredAt),
    round: order.round,
    askedBefore: order.askedBefore.map(toOwner),
    maxOwners: MAX_OWNERS_AGAIN,
    handedOver: !!order.handedOverAt,
    collectedAt: order.collectedAt && weekdayDayTime(order.collectedAt),
    price: order.quote && {
      total: sgd(order.quote.totalCents),
      note: order.quote.note,
    },
    serviceFee: sgd(order.serviceFeeCents),
    total: order.payment
      ? sgd(order.payment.totalCents)
      : order.quote && sgd(order.quote.totalCents + order.serviceFeeCents),
    awaitingPayment: status === "accepted" && !!order.quote && !order.payment,
    payBy: order.payBy && relativeDayClock(order.payBy).toLowerCase(),
    payment: order.payment && {
      method: PAYMENT_METHOD[order.payment.method] ?? "your chosen method",
      at: fullDayClock(order.payment.at),
      when: relativeDayClock(order.payment.at),
      total: sgd(order.payment.totalCents),
      receiptNumber: order.payment.receiptNumber,
    },
    report: order.report && {
      reason: order.report.reason,
      at: day(order.report.at),
    },
    releaseCause: showRelease && releasedBy ? order.release?.cause : undefined,
    readyBy:
      order.expectedReadyOn && (status === "accepted" || status === "printing")
        ? weekdayDay(order.expectedReadyOn)
        : undefined,
    rating: order.rating && {
      stars: order.rating.stars,
      tags: order.rating.tags,
      comment: order.rating.comment,
    },
    chat: order.chat && {
      state: order.chat.state,
      messages: [],
      deletesOn:
        order.chat.state !== "deleted" && order.chat.deletesOn
          ? weekdayDay(order.chat.deletesOn)
          : undefined,
      daysLeft: order.chat.deletesOn
        ? Math.max(
            0,
            Math.ceil(
              (Date.parse(order.chat.deletesOn) - Date.now()) / 86_400_000,
            ),
          )
        : undefined,
      deletedOn:
        order.chat.state === "deleted" && order.chat.deletesOn
          ? weekdayDay(order.chat.deletesOn)
          : undefined,
    },
    timeline: timeline(order),
    unread: order.chat?.unread || undefined,
    summary: summary(order, lines, candidates?.length ?? 0, releasedBy),
  };
}

/** The chat's messages, with a divider before the first unread one. */
export function toChatMessages(
  chat: Pick<ApiOrderChat, "messages" | "firstUnreadId">,
): ChatMessage[] {
  const start = chat.messages.findIndex((m) => m.id === chat.firstUnreadId);
  const unread =
    start < 0
      ? 0
      : chat.messages.slice(start).filter((m) => m.kind === "theirs").length;
  return chat.messages.flatMap((m) => {
    // Any kind this version doesn't know shows as a note, not as someone's words.
    const isPerson = m.kind === "mine" || m.kind === "theirs";
    const message: ChatMessage = {
      id: m.id,
      kind: isPerson ? m.kind : "system",
      text: m.text,
      time: isPerson ? messageTime(m.at) : undefined,
      photo: m.photo,
    };
    return m.id === chat.firstUnreadId
      ? [{ id: "divider", kind: "divider", text: `${unread} new` }, message]
      : [message];
  });
}
