import type { makerProfiles } from "@web/db/schema/makers";
import type { OrderEvent } from "../types";

/** What a Maker chose in Print requests that decides who sees them. */
type MakerLimits = Pick<
  typeof makerProfiles.$inferSelect,
  | "breakUntil"
  | "maxJobs"
  | "requestMaxKm"
  | "requestMinCents"
  | "requestMaxPieces"
>;

/**
 * Whether a customer is offered this Maker. "hidden" is the Maker's own
 * choice, or a block: the customer is never told. "tooFar" is only the
 * customer's own travel distance, so they can be told and change it.
 */
export function matchMaker(
  maker: MakerLimits,
  request: {
    now: Date;
    distanceKm: number;
    pieces: number;
    /** This Maker's own estimate. Unset when it can't be worked out. */
    estimateCents?: number;
    /** Jobs this Maker accepted and hasn't finished. */
    openJobs: number;
    isBlocked: boolean;
    /** How far the customer will travel. Null for any distance. */
    travelKm: number | null;
  },
): "offered" | "tooFar" | "hidden" {
  const { estimateCents } = request;
  const isHidden =
    request.isBlocked ||
    (maker.breakUntil !== null && maker.breakUntil > request.now) ||
    (maker.maxJobs !== null && request.openJobs >= maker.maxJobs) ||
    (maker.requestMaxKm !== null && request.distanceKm > maker.requestMaxKm) ||
    (maker.requestMaxPieces !== null &&
      request.pieces > maker.requestMaxPieces) ||
    (maker.requestMinCents !== null &&
      estimateCents !== undefined &&
      estimateCents < maker.requestMinCents);
  if (isHidden) return "hidden";
  return request.travelKm !== null && request.distanceKm > request.travelKm
    ? "tooFar"
    : "offered";
}

/**
 * Whether an open request already went to other Makers for the customer. Each
 * round they chose themself follows an expiry or a release, so any round
 * beyond those was sent for them.
 */
export const hasAskedOthers = (
  round: number,
  events: Pick<OrderEvent, "status">[],
) =>
  round - 1 >
  events.filter((e) => e.status === "expired" || e.status === "released")
    .length;
