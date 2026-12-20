import { Card, Table } from "@heroui/react";
import { ModelLink } from "@web/components/model-link";
import type { Job } from "@web/lib/data/types";
import { formatDimensions, formatMinutes } from "@web/lib/format";

const num = "font-mono tabular-nums whitespace-nowrap";

/** Every model in the order with its material, colour, quantity and estimates. */
export function LinesCard({ job }: { job: Job }) {
  const notes = job.lines.filter((l) => l.note);
  const linked = job.lines.filter((l) => l.sourceUrl).length;

  return (
    <Card role="region" aria-label="Models in this order" className="gap-4">
      <Table variant="secondary">
        <Table.ScrollContainer>
          <Table.Content aria-label="Models in this order" className="min-w-xl">
            <Table.Header>
              <Table.Column isRowHeader>Model</Table.Column>
              <Table.Column>Material</Table.Column>
              <Table.Column className="text-right">Qty</Table.Column>
              <Table.Column>Size</Table.Column>
              <Table.Column className="text-right">Filament</Table.Column>
              <Table.Column className="text-right">Time</Table.Column>
            </Table.Header>
            <Table.Body>
              {job.lines.map((line) => (
                <Table.Row key={line.id} id={line.id}>
                  <Table.Cell>
                    <span className="flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="size-9 shrink-0 rounded-lg border border-foreground/12"
                        style={{ backgroundColor: line.colour.hex }}
                      />
                      <span className="flex flex-col">
                        <span className="font-medium">{line.name}</span>
                        {line.sourceUrl && (
                          <ModelLink url={line.sourceUrl} className="text-sm" />
                        )}
                      </span>
                    </span>
                  </Table.Cell>
                  <Table.Cell className="whitespace-nowrap">
                    {line.material.toUpperCase()} · {line.colour.name}
                  </Table.Cell>
                  <Table.Cell className={`text-right ${num}`}>
                    ×{line.quantity}
                  </Table.Cell>
                  <Table.Cell className={`text-default-soft-foreground ${num}`}>
                    {line.sizeMm ? (
                      formatDimensions(line.sizeMm)
                    ) : (
                      <span className="font-sans text-muted">
                        Check the link
                      </span>
                    )}
                  </Table.Cell>
                  <Table.Cell className={`text-right ${num}`}>
                    {line.grams !== undefined && `${line.grams} g`}
                  </Table.Cell>
                  <Table.Cell className={`text-right ${num}`}>
                    {line.minutes !== undefined && formatMinutes(line.minutes)}
                  </Table.Cell>
                </Table.Row>
              ))}
              <Table.Row id="total" className="font-semibold">
                <Table.Cell>Total</Table.Cell>
                <Table.Cell>{null}</Table.Cell>
                <Table.Cell className={`text-right ${num}`}>
                  ×{job.pieces}
                </Table.Cell>
                <Table.Cell className="whitespace-nowrap font-normal text-muted">
                  {(job.grams === undefined || job.minutes === undefined) &&
                    linked > 0 &&
                    (linked === 1 ? "Check the link" : "Check the links")}
                </Table.Cell>
                <Table.Cell className={`text-right ${num}`}>
                  {job.grams !== undefined && `${job.grams} g`}
                </Table.Cell>
                <Table.Cell className={`text-right ${num}`}>
                  {job.minutes !== undefined && formatMinutes(job.minutes)}
                </Table.Cell>
              </Table.Row>
            </Table.Body>
          </Table.Content>
        </Table.ScrollContainer>
      </Table>

      {notes.map((line) => (
        <div key={line.id} className="text-muted text-sm">
          <span className="font-medium text-foreground">
            Customer's note on the {line.name.toLowerCase()}:
          </span>{" "}
          {line.note}
        </div>
      ))}
    </Card>
  );
}
