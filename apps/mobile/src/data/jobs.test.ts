import {
  closedText,
  howJobEnded,
  jobStatusLabel,
  jobWhen,
  youGet,
} from "@mobile/data/jobs";
import { statusLabel } from "@mobile/data/mock";
import type { Job, Request } from "@web/lib/data/types";
import { expect, test } from "vitest";

const job = (changes: object) =>
  ({
    status: "accepted",
    acceptedAt: "2026-12-08T02:00:00Z",
    readyOn: "2026-12-10",
    customer: { firstName: "Ru Chern" },
    ...changes,
  }) as unknown as Job;

const request = (changes: object) => changes as unknown as Request;

test("says what the Maker gets after the fee", () => {
  expect(youGet(4000)).toBe("You get S$ 38.00 after Tinkroo's 5% fee");
  // The fee is rounded to a whole cent: 5% of S$ 12.50 is 62.5 cents
  expect(youGet(1250)).toBe("You get S$ 11.87 after Tinkroo's 5% fee");
});

test("shows the date that matters at each stage", () => {
  expect(jobWhen(job({}))).toBe("Ready by Thu 10 Dec");
  expect(
    jobWhen(job({ status: "printing", printingAt: "2026-12-08T04:30:00Z" })),
  ).toBe("Started Tue 8 Dec, 12:30");
  expect(
    jobWhen(
      job({
        status: "released",
        release: { cause: "notPaid", reason: "", at: "2026-12-09T02:00:00Z" },
      }),
    ),
  ).toBe("Ended Wed 9 Dec");
});

test("says whether an accepted job is paid", () => {
  expect(jobStatusLabel(job({}))).toBe("Waiting for payment");
  expect(jobStatusLabel(job({ paidAt: "2026-12-08T04:00:00Z" }))).toBe(
    "Paid, ready to start",
  );
});

test("accepts a status from a newer server", () => {
  const unknown = job({ status: "posting" });
  expect(jobStatusLabel(unknown)).toBe("Updated");
  expect(jobWhen(unknown)).toBe("Accepted Tue 8 Dec");
  expect(statusLabel("picking" as "ready")).toBe("Updated");
});

test("accepts a release cause from a newer server", () => {
  const release = { cause: "other", reason: "", at: "2026-12-09T02:00:00Z" };
  const unknown = job({ status: "released", release });
  expect(howJobEnded(unknown).title).toBe("This order ended");
  expect(jobWhen(unknown)).toBe("Ended Wed 9 Dec");
});

test("says why a request closed, without guessing", () => {
  const [taken] = closedText(request({ state: "cleared" }));
  expect(taken).toBe("Another Maker accepted this first");
  const [unknownState] = closedText(request({ state: "withdrawn" }));
  expect(unknownState).toBe("This request is closed");
  const [unknownReason] = closedText(
    request({ state: "cleared", clearedBy: "not_picked" }),
  );
  expect(unknownReason).toBe("This request is closed");
});
