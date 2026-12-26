import "server-only";
import { db as postgres } from "@web/db";
import {
  orderCandidates,
  orderEvents,
  orderLineFiles,
  orderLines,
  orders as orderTable,
} from "@web/db/schema/orders";
import { locatePostalCode } from "@web/lib/geocode";
import { notify } from "@web/lib/push";
import { cartLineError, isModelLink } from "../customer/items";
import { measuredLines, measuredOrderLines } from "../customer/measures";
import { REQUEST_LINES_MAX } from "../limits";
import { MAKER_WITH } from "../maker/record";
import { uploadedFile } from "../model-files";
import { areaFor, makerDistance } from "../postal";
import { fail, ok } from "../result";
import { DAY_MS } from "../time";
import type {
  ActionResult,
  Maker,
  NearbyMakers,
  NewRequestLine,
} from "../types";
import { estimateFor, nearbyMakers } from "./matching";
import {
  expireLater,
  MAX_MAKERS_FIRST,
  newRequestPush,
  sendRound,
} from "./rounds";
import {
  alreadyAsked,
  baseSnapshot,
  maker,
  myOrderRow,
  toLineRow,
  withMakers,
} from "./rows";
import { loadSnapshot } from "./snapshot";

/** A Maker's profile as customers see it. Null for an unknown id or the customer themself. */
export async function getMaker(
  id: string,
  postalCode?: string,
): Promise<Maker | null> {
  const s = await baseSnapshot();
  if (id === s.me) return null;
  const record = await postgres.query.makerProfiles.findFirst({
    where: { userId: id },
    with: MAKER_WITH,
  });
  if (!record) return null;
  await withMakers(s, [record]);
  const from = postalCode ? await locatePostalCode(postalCode) : null;
  return maker(
    s,
    id,
    (from && (await makerDistance(record.postalCode, from))) ?? 0,
  );
}

const MAX_MAKERS_AGAIN = 5;

/** Owners who can print a cart, or an expired or released order. */
export async function listNearbyMakers(
  input: ({ orderId: string } | { lines: NewRequestLine[] }) & {
    postalCode: string;
  },
): Promise<NearbyMakers | null> {
  // No page or screen sends anything else
  if (!/^\d{6}$/.test(input.postalCode)) return null;
  if ("orderId" in input) {
    const s = await loadSnapshot(input.orderId);
    const row = myOrderRow(s, input.orderId);
    return row
      ? nearbyMakers(
          s,
          s.me,
          await measuredOrderLines(s.me, row.lines),
          alreadyAsked(row),
          input.postalCode,
        )
      : null;
  }
  // The cart can't hold this many, so no page or screen sends it
  if (input.lines.length > REQUEST_LINES_MAX) return null;
  const s = await baseSnapshot();
  const measured = await measuredLines(s.me, input.lines.map(toLineRow));
  return nearbyMakers(
    s,
    s.me,
    measured.lines,
    [],
    input.postalCode,
    measured.state,
  );
}

/**
 * Why a line can't be sent, if it can't. A model without a size or a link is
 * fine: the website sends a file it couldn't measure that way.
 */
function lineError(line: NewRequestLine) {
  if (!line.name.trim()) return "Give the model a name.";
  if (
    line.sizeMm &&
    !(
      line.sizeMm.length === 3 &&
      line.sizeMm.every((mm) => Number.isFinite(mm) && mm > 0)
    )
  )
    return "This model's size isn't right.";
  if (line.sourceUrl && !isModelLink(line.sourceUrl))
    return "Use a link from Printables, MakerWorld or Thingiverse.";
  return cartLineError(line);
}

/** Sends the whole cart as one request to up to 3 owners. */
export async function sendRequest(input: {
  lines: NewRequestLine[];
  ownerIds: string[];
  postalCode: string;
}): Promise<ActionResult<{ id: string }>> {
  if (input.lines.length === 0)
    return fail("invalid_input", "Your cart is empty.");
  if (input.lines.length > REQUEST_LINES_MAX)
    return fail(
      "invalid_input",
      `You can request up to ${REQUEST_LINES_MAX} models at a time.`,
    );
  const badLine = input.lines.map(lineError).find(Boolean);
  if (badLine) return fail("invalid_input", badLine);
  const ownerIds = [...new Set(input.ownerIds)];
  if (ownerIds.length === 0 || ownerIds.length > MAX_MAKERS_FIRST)
    return fail("invalid_input", `Choose 1 to ${MAX_MAKERS_FIRST} Makers.`);
  const postalCode = input.postalCode.trim();
  const area = areaFor(postalCode);
  if (!area) return fail("invalid_input", "Enter your 6-digit postal code.");
  const s = await baseSnapshot();
  if (input.lines.some((l) => !l.file))
    return fail(
      "invalid_input",
      "Add the model file for every model in your cart.",
    );
  const files = await Promise.all(
    input.lines.map((l) => l.file && uploadedFile(s.me, l.file)),
  );
  if (files.some((f) => !f))
    return fail(
      "invalid_input",
      "One of your model files didn't upload. Add it again from your cart.",
    );
  const measured = await measuredLines(
    s.me,
    input.lines
      .map((l, i) => ({ ...l, file: files[i] ?? undefined }))
      .map(toLineRow),
  );
  const lines = measured.lines;
  const { eligible, estimateState } = await nearbyMakers(
    s,
    s.me,
    lines,
    [],
    postalCode,
    measured.state,
  );
  if (ownerIds.some((id) => !eligible.some((m) => m.id === id)))
    return fail(
      "invalid_input",
      "One of those Makers can't take this order. Choose again.",
    );
  const kmTo = (id: string) =>
    eligible.find((m) => m.id === id)?.distanceKm ?? 0;
  const at = new Date();
  const expiresAt = new Date(at.getTime() + DAY_MS);
  const id = await postgres.transaction(async (tx) => {
    const [order] = await tx
      .insert(orderTable)
      .values({
        customerUserId: s.me,
        title:
          lines.length > 1
            ? `${lines[0].name} and ${lines.length - 1} more`
            : lines[0].name,
        pickupArea: area,
        travel: "km5",
        status: "requested",
        sentAt: at,
        expiresAt,
        createdAt: at,
        updatedAt: at,
      })
      .returning({ id: orderTable.id });
    await tx
      .insert(orderEvents)
      .values({ orderId: order.id, status: "requested", at });
    for (const [position, line] of lines.entries()) {
      const [saved] = await tx
        .insert(orderLines)
        .values({
          orderId: order.id,
          position,
          name: line.name,
          material: line.material,
          colourId: line.colourId,
          quantity: line.quantity,
          sizeMm: line.sizeMm ?? null,
          gramsEach: line.gramsEach ?? null,
          minutesEach: line.minutesEach ?? null,
          sourceUrl: line.sourceUrl ?? null,
          note: line.note ?? null,
        })
        .returning({ id: orderLines.id });
      if (line.files.length > 0)
        await tx.insert(orderLineFiles).values(
          line.files.map((f) => ({
            lineId: saved.id,
            name: f.name,
            sizeBytes: f.sizeBytes,
            storageKey: f.storageKey ?? null,
          })),
        );
    }
    await tx.insert(orderCandidates).values(
      ownerIds.map((makerUserId) => ({
        orderId: order.id,
        round: 1,
        makerUserId,
        state: "waiting" as const,
        distanceKm: kmTo(makerUserId),
        estimate:
          estimateState === "ready"
            ? (estimateFor(s, makerUserId, lines) ?? null)
            : null,
      })),
    );

    return order.id;
  });
  expireLater(id, expiresAt);
  notify(ownerIds, newRequestPush(id, lines.length, area));
  return { ok: true, data: { id } };
}

/** Sends an expired or released order to up to 5 new owners. */
export async function chooseMakersAgain(
  id: string,
  ownerIds: string[],
  postalCode: string,
): Promise<ActionResult> {
  const s = await loadSnapshot(id);
  const row = myOrderRow(s, id);
  if (!row) return fail("not_found", "Order not found.");
  if (row.status !== "expired" && row.status !== "released")
    return fail("invalid_state", "This order is already with a Maker.");
  const chosen = [...new Set(ownerIds)];
  if (chosen.length === 0 || chosen.length > MAX_MAKERS_AGAIN)
    return fail("invalid_input", `Choose 1 to ${MAX_MAKERS_AGAIN} Makers.`);
  const code = postalCode.trim();
  const area = areaFor(code);
  if (!area) return fail("invalid_input", "Enter your 6-digit postal code.");
  const lines = await measuredOrderLines(s.me, row.lines);
  const nearby = await nearbyMakers(s, s.me, lines, alreadyAsked(row), code);
  if (chosen.some((ownerId) => !nearby.eligible.some((m) => m.id === ownerId)))
    return fail(
      "invalid_input",
      "One of those Makers can't take this order. Choose again.",
    );
  const sent = await sendRound(s, row, ["expired", "released"], {
    lines,
    makerIds: chosen,
    area,
    nearby,
  });
  if (sent) notify(chosen, newRequestPush(id, row.lines.length, area));
  return sent
    ? ok
    : fail("invalid_state", "This order is already with a Maker.");
}
