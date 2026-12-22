import { Card } from "@heroui/react";
import { PrintersList } from "@web/app/maker/components/printers-list";
import type { OwnerProfile } from "@web/lib/data/types";

type Props = Pick<OwnerProfile, "printers" | "printsDone">;

export function PrinterCard({ printers, printsDone }: Props) {
  return (
    <Card id="printers" className="scroll-mt-6">
      <Card.Header>
        <Card.Title>Printers</Card.Title>
        <Card.Description>
          A request comes to you if it fits any one of them. Each needs a photo,
          which only Tinkroo sees.
        </Card.Description>
      </Card.Header>
      <Card.Content className="gap-4">
        <PrintersList printers={printers} fromProfile />
        <dl className="flex flex-col gap-1">
          <dt className="text-muted text-sm">Prints done</dt>
          <dd className="font-medium font-mono tabular-nums">{printsDone}</dd>
        </dl>
      </Card.Content>
    </Card>
  );
}
