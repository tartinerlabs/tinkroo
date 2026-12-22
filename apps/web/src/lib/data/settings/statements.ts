/** The sums behind a Maker's monthly statements. All amounts are in cents. */

/** One paid payment, as stored. */
export type StatementPayment = {
  orderId: string;
  title: string;
  paidAt: Date;
  /** What the customer paid, with the service fee. */
  amountCents: number;
  /** The Maker's price. */
  quoteCents: number;
  commissionCents: number;
  refundedCents: number;
  refundedAt: Date | null;
  disputedAt: Date | null;
  /** The Maker's share taken back for a lost dispute. */
  disputeReversedCents: number;
};

export type StatementLine = {
  orderId: string;
  title: string;
  /** When the customer paid, or got their money back (ISO). */
  at: string;
  priceCents: number;
  feeCents: number;
  /** The Maker's share that went back to the customer. */
  returnedCents: number;
  /** Price, less the fee, less what was returned. */
  earnedCents: number;
};

export type Statement = {
  /** "2026-12", in Singapore time. */
  month: string;
  /** Jobs paid for this month and not fully refunded in it. */
  jobs: number;
  priceCents: number;
  feeCents: number;
  returnedCents: number;
  earnedCents: number;
  lines: StatementLine[];
};

/** Singapore is always 8 hours ahead of UTC. */
export const singaporeMonth = (at: Date) =>
  new Date(at.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 7);

/**
 * One statement per month with a payment in it, newest first. Money returned
 * in a later month is a line of its own in that month, so the month it was
 * earned in stays as it was. Lost disputes count from the day they were opened,
 * the only date we keep.
 */
export function buildStatements(payments: StatementPayment[]): Statement[] {
  const months = new Map<string, StatementLine[]>();
  const add = (at: Date, line: Omit<StatementLine, "at" | "earnedCents">) => {
    const month = singaporeMonth(at);
    const lines = months.get(month) ?? [];
    months.set(month, lines);
    lines.push({
      ...line,
      at: at.toISOString(),
      earnedCents: line.priceCents - line.feeCents - line.returnedCents,
    });
  };

  for (const p of payments) {
    const { orderId, title } = p;
    const share = p.quoteCents - p.commissionCents;
    const returnedAt =
      p.refundedAt ?? (p.disputeReversedCents > 0 ? p.disputedAt : null);
    // Refunds take back the Maker's share of what was refunded; a lost card
    // dispute takes back what we stored when we reversed it
    const returnedCents = p.refundedAt
      ? Math.round((share * p.refundedCents) / p.amountCents)
      : p.disputeReversedCents;
    const isSameMonth =
      returnedAt && singaporeMonth(returnedAt) === singaporeMonth(p.paidAt);
    add(p.paidAt, {
      orderId,
      title,
      priceCents: p.quoteCents,
      feeCents: p.commissionCents,
      returnedCents: isSameMonth ? returnedCents : 0,
    });
    if (returnedAt && !isSameMonth)
      add(returnedAt, {
        orderId,
        title,
        priceCents: 0,
        feeCents: 0,
        returnedCents,
      });
  }

  const sum = (
    lines: StatementLine[],
    key: "priceCents" | "feeCents" | "returnedCents" | "earnedCents",
  ) => lines.reduce((total, line) => total + line[key], 0);

  return [...months]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([month, lines]) => ({
      month,
      jobs: lines.filter((l) => l.earnedCents > 0).length,
      priceCents: sum(lines, "priceCents"),
      feeCents: sum(lines, "feeCents"),
      returnedCents: sum(lines, "returnedCents"),
      earnedCents: sum(lines, "earnedCents"),
      lines: lines.sort((a, b) => a.at.localeCompare(b.at)),
    }));
}
