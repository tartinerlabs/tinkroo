"use client";

import {
  Button,
  Card,
  Chip,
  CloseButton,
  Dropdown,
  Label,
  Switch,
} from "@heroui/react";
import { setMaterialStockAction } from "@web/lib/actions";
import type {
  Colour,
  Material,
  MaterialId,
  StockMaterial,
} from "@web/lib/data/types";
import { useState } from "react";
import { SaveError, SaveStatus, useAutosave } from "./autosave";

type Props = {
  materials: Material[];
  stock: StockMaterial[];
  /** Every colour the owner can add. */
  palette: Colour[];
};

type Row = { colours: Colour[]; spools: number; on: boolean };

function initialRows(materials: Material[], stock: StockMaterial[]) {
  return Object.fromEntries(
    materials.map((m) => {
      const s = stock.find((x) => x.material === m.id);
      const colours = s?.colours ?? [];
      return [
        m.id,
        { colours, spools: s?.spools ?? 0, on: colours.length > 0 },
      ];
    }),
  ) as Record<MaterialId, Row>;
}

export function StockCard({ materials, stock, palette }: Props) {
  const [rows, setRows] = useState(() => initialRows(materials, stock));
  const { isPending, saved, error, save } = useAutosave();
  // Materials with a save in flight; their controls stay disabled so saves for
  // one material never overlap and the rollback snapshot stays valid.
  const [savingMaterials, setSavingMaterials] = useState<Set<MaterialId>>(
    () => new Set(),
  );

  function saveColours(material: MaterialId, colours: Colour[]) {
    const before = rows[material];
    setRows((r) => ({
      ...r,
      [material]: { ...r[material], colours, on: colours.length > 0 },
    }));
    setSavingMaterials((s) => new Set(s).add(material));
    save(
      async () => {
        try {
          return await setMaterialStockAction(
            material,
            colours.map((c) => c.id),
          );
        } finally {
          setSavingMaterials((s) => {
            const next = new Set(s);
            next.delete(material);
            return next;
          });
        }
      },
      () => setRows((r) => ({ ...r, [material]: before })),
    );
  }

  function toggle(material: MaterialId, on: boolean) {
    if (on) {
      // Nothing to save until a colour is added; the row prompts for one.
      setRows((r) => ({ ...r, [material]: { ...r[material], on: true } }));
    } else if (rows[material].colours.length === 0) {
      setRows((r) => ({ ...r, [material]: { ...r[material], on: false } }));
    } else {
      saveColours(material, []);
    }
  }

  return (
    <Card id="filament" className="scroll-mt-6">
      <Card.Header className="flex-row flex-wrap items-start justify-between gap-x-4">
        <div className="flex flex-col gap-1">
          <Card.Title>Filament in stock</Card.Title>
          <Card.Description>
            Remove a colour when it runs out, or switch off a whole material.
            You only get requests where one of your printers fits every model
            and you stock every material and colour.
          </Card.Description>
        </div>
        <SaveStatus isPending={isPending} saved={saved} />
      </Card.Header>
      <Card.Content className="gap-0">
        <SaveError error={error} />
        <ul className="flex flex-col">
          {materials.map((m) => {
            const row = rows[m.id];
            const isSaving = savingMaterials.has(m.id);
            const available = palette.filter(
              (c) => !row.colours.some((x) => x.id === c.id),
            );
            return (
              <li
                key={m.id}
                className="flex flex-wrap items-center gap-4 border-t border-separator py-4"
              >
                <Switch
                  aria-label={`${m.name} in stock`}
                  isSelected={row.on}
                  isDisabled={isSaving}
                  onChange={(on) => toggle(m.id, on)}
                >
                  <Switch.Content>
                    <Switch.Control>
                      <Switch.Thumb />
                    </Switch.Control>
                  </Switch.Content>
                </Switch>
                <div className="w-36">
                  <div className="font-medium">{m.name}</div>
                  <div className="text-muted text-sm">
                    <SpoolsNote row={row} />
                  </div>
                </div>
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                  {row.colours.map((c) => (
                    <Chip key={c.id} variant="secondary">
                      <span
                        aria-hidden="true"
                        className="size-4 shrink-0 rounded-full border border-separator"
                        style={{ backgroundColor: c.hex }}
                      />
                      <Chip.Label>{c.name}</Chip.Label>
                      <CloseButton
                        aria-label={`Remove ${m.name} ${c.name}`}
                        isDisabled={isSaving}
                        onPress={() =>
                          saveColours(
                            m.id,
                            row.colours.filter((x) => x.id !== c.id),
                          )
                        }
                      />
                    </Chip>
                  ))}
                  <Dropdown>
                    <Button
                      aria-label={`Add ${m.name} colour`}
                      size="sm"
                      variant="outline"
                      isDisabled={isSaving || available.length === 0}
                    >
                      Add colour
                    </Button>
                    <Dropdown.Popover>
                      <Dropdown.Menu
                        aria-label={`${m.name} colours`}
                        onAction={(key) => {
                          const colour = available.find((c) => c.id === key);
                          if (colour)
                            saveColours(m.id, [...row.colours, colour]);
                        }}
                      >
                        {available.map((c) => (
                          <Dropdown.Item
                            key={c.id}
                            id={c.id}
                            textValue={c.name}
                          >
                            <span
                              aria-hidden="true"
                              className="size-4 shrink-0 rounded-full border border-separator"
                              style={{ backgroundColor: c.hex }}
                            />
                            <Label>{c.name}</Label>
                          </Dropdown.Item>
                        ))}
                      </Dropdown.Menu>
                    </Dropdown.Popover>
                  </Dropdown>
                  {row.on && row.colours.length === 0 && (
                    <p className="text-sm text-muted">
                      Add a colour to start getting {m.name} requests.
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </Card.Content>
    </Card>
  );
}

function SpoolsNote({ row }: { row: Row }) {
  if (row.colours.length === 0) return "Not in stock";
  if (row.spools === 0) return "In stock";
  return (
    <>
      <span className="font-mono tabular-nums">{row.spools}</span>{" "}
      {row.spools === 1 ? "spool" : "spools"}
    </>
  );
}
