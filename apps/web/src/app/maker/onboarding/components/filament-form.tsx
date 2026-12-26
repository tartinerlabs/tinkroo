"use client";

import {
  Alert,
  Button,
  buttonVariants,
  Checkbox,
  Description,
  Fieldset,
  Form,
  Tag,
  TagGroup,
} from "@heroui/react";
import { isRedirect } from "@web/components/is-redirect";
import { saveFilamentAction } from "@web/lib/actions";
import type {
  Colour,
  Material,
  MaterialId,
  StockMaterial,
} from "@web/lib/data/types";
import NextLink from "next/link";
import { type FormEvent, useState, useTransition } from "react";

type Props = {
  materials: Material[];
  stock: StockMaterial[];
  /** Every colour the owner can pick. */
  palette: Colour[];
  /** Where to go after saving. */
  next: string;
};

type Row = { on: boolean; colourIds: Set<string> };

export function FilamentForm({ materials, stock, palette, next }: Props) {
  const [rows, setRows] = useState(
    () =>
      Object.fromEntries(
        materials.map((m) => {
          const ids = stock
            .find((s) => s.material === m.id)
            ?.colours.map((c) => c.id);
          return [m.id, { on: Boolean(ids?.length), colourIds: new Set(ids) }];
        }),
      ) as Record<MaterialId, Row>,
  );
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const matched = materials
    .map((m) => ({ name: m.name, count: rows[m.id].colourIds.size }))
    .filter((m, i) => rows[materials[i].id].on && m.count > 0);

  function update(id: MaterialId, row: Partial<Row>) {
    setRows((r) => ({ ...r, [id]: { ...r[id], ...row } }));
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      try {
        const result = await saveFilamentAction(
          materials.map((m) => ({
            material: m.id,
            colourIds: rows[m.id].on ? [...rows[m.id].colourIds] : [],
          })),
          next,
        );
        if (!result.ok) setError(result.error);
      } catch (e) {
        if (isRedirect(e)) throw e;
        setError("Couldn't save. Check your connection and try again.");
      }
    });
  }

  return (
    <Form onSubmit={submit} className="flex flex-col gap-6">
      <Fieldset>
        <Fieldset.Legend>Materials</Fieldset.Legend>
        <ul className="flex flex-col divide-y divide-separator">
          {materials.map((m) => {
            const row = rows[m.id];
            return (
              <li
                key={m.id}
                className="flex flex-col gap-4 py-4 first:pt-0 last:pb-0"
              >
                <Checkbox
                  isSelected={row.on}
                  onChange={(on) => update(m.id, { on })}
                >
                  <Checkbox.Content>
                    <Checkbox.Control>
                      <Checkbox.Indicator />
                    </Checkbox.Control>
                    {m.name}
                  </Checkbox.Content>
                  <Description>{m.hint}</Description>
                </Checkbox>
                {row.on && (
                  <TagGroup
                    aria-label={`${m.name} colours`}
                    selectionMode="multiple"
                    selectedKeys={row.colourIds}
                    onSelectionChange={(keys) =>
                      update(m.id, {
                        colourIds:
                          keys === "all"
                            ? new Set(palette.map((c) => c.id))
                            : new Set([...keys].map(String)),
                      })
                    }
                    className="md:pl-8"
                  >
                    <TagGroup.List>
                      {palette.map((c) => (
                        <Tag key={c.id} id={c.id} textValue={c.name}>
                          <span
                            aria-hidden="true"
                            className="size-4 shrink-0 rounded-full border border-separator"
                            style={{ backgroundColor: c.hex }}
                          />
                          {c.name}
                        </Tag>
                      ))}
                    </TagGroup.List>
                  </TagGroup>
                )}
              </li>
            );
          })}
        </ul>
      </Fieldset>

      {matched.length > 0 && (
        <p className="text-muted text-sm">
          You'll match requests for{" "}
          {new Intl.ListFormat("en-GB", { type: "conjunction" }).format(
            matched.map(
              (m, i) =>
                `${m.name} in ${m.count}${i === 0 ? (m.count === 1 ? " colour" : " colours") : ""}`,
            ),
          )}
          .
        </p>
      )}
      {matched.length === 1 && matched[0].count === 1 && (
        <p className="text-sm text-muted">
          Your setup is narrow, so you may get few requests. PLA in white or
          charcoal covers the most models.
        </p>
      )}
      {error && (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Not saved</Alert.Title>
            <Alert.Description>{error}</Alert.Description>
          </Alert.Content>
        </Alert>
      )}

      <div className="flex gap-2">
        <Button type="submit" isPending={isPending}>
          Save filament
        </Button>
        <NextLink
          href="/maker/onboarding"
          className={buttonVariants({ variant: "outline" })}
        >
          Cancel
        </NextLink>
      </div>
    </Form>
  );
}
