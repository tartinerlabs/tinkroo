import { Card, Link } from "@heroui/react";
import { serializeOnboarding } from "@web/app/maker/onboarding/search-params";
import type { MakerPrices, Material, MaterialId } from "@web/lib/data/types";
import { formatSgd } from "@web/lib/format";

type Props = { prices?: MakerPrices; materials: Material[] };

const EDIT_HREF = serializeOnboarding("/maker/onboarding", {
  step: "prices",
});

export function PricesCard({ prices, materials }: Props) {
  const rows = prices
    ? [
        { label: "Minimum order", value: formatSgd(prices.minOrderCents) },
        {
          label: "Setup fee",
          value: `${formatSgd(prices.setupFeeCents)} per order`,
        },
        ...(Object.entries(prices.perGramCents) as [MaterialId, number][]).map(
          ([id, cents]) => ({
            label: materials.find((m) => m.id === id)?.name ?? id,
            value: `${formatSgd(cents)} per gram`,
          }),
        ),
        {
          label: "Long prints, over 10 hours",
          value: `${formatSgd(prices.longPrintPerHourCents)} per hour`,
        },
        {
          label: "Multi-colour",
          value: `${formatSgd(prices.multiColourPerModelCents)} per model`,
        },
        { label: "Urgent orders", value: `${prices.urgentPercent}% extra` },
        ...(prices.bulk
          ? [
              {
                label: "Bulk price",
                value: `${prices.bulk.pieces} pieces for ${formatSgd(prices.bulk.totalCents)}`,
              },
            ]
          : []),
      ]
    : [];

  return (
    <Card id="prices" className="scroll-mt-6">
      <Card.Header className="flex-row items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <Card.Title>Your prices</Card.Title>
          <Card.Description>
            Your guide when you price an order. Customers only see the one total
            you give when you accept.
          </Card.Description>
        </div>
        {prices && (
          <Link
            href={EDIT_HREF}
            aria-label="Edit your prices"
            className="text-sm"
          >
            Edit
          </Link>
        )}
      </Card.Header>
      <Card.Content className="gap-4">
        {prices ? (
          <dl className="grid grid-cols-2 gap-4 md:grid-cols-3">
            {rows.map((r) => (
              <div key={r.label} className="flex flex-col gap-1">
                <dt className="text-muted text-sm">{r.label}</dt>
                <dd className="font-mono font-medium tabular-nums">
                  {r.value}
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="text-sm text-muted">
            Not set. <Link href={EDIT_HREF}>Add prices</Link>
          </p>
        )}
      </Card.Content>
    </Card>
  );
}
