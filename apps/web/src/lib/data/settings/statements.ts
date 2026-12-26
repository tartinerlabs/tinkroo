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
    // A refund takes back the Maker's share of what was refunded. A lost card
    // dispute takes back what we stored when we reversed it, which is only what
    // an earlier refund left. A payment can have both, on different days
    const returns = [
      {
        at: p.refundedAt,
        cents: Math.round((share * p.refundedCents) / p.amountCents),
      },
      { at: p.disputedAt, cents: p.disputeReversedCents },
    ].flatMap(({ at, cents }) => (at && cents > 0 ? [{ at, cents }] : []));
    const paidMonth = singaporeMonth(p.paidAt);
    const isSameMonth = ({ at }: { at: Date }) =>
      singaporeMonth(at) === paidMonth;
    add(p.paidAt, {
      orderId,
      title,
      priceCents: p.quoteCents,
      feeCents: p.commissionCents,
      returnedCents: returns
        .filter(isSameMonth)
        .reduce((total, { cents }) => total + cents, 0),
    });
    for (const { at, cents } of returns.filter((r) => !isSameMonth(r)))
      add(at, {
        orderId,
        title,
        priceCents: 0,
        feeCents: 0,
        returnedCents: cents,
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
