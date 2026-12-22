"use client";

import {
  Card,
  Description,
  FieldError,
  Input,
  Label,
  ListBox,
  Select,
  TextField,
} from "@heroui/react";
import { updatePickupLocationAction } from "@web/lib/actions";
import { useState } from "react";
import { SaveError, SaveStatus, useAutosave } from "./autosave";

type Props = { area: string; postalCode: string; areas: string[] };

export function PickupCard({
  area: savedArea,
  postalCode: savedPostalCode,
  areas,
}: Props) {
  const [area, setArea] = useState(savedArea);
  const [postalCode, setPostalCode] = useState(savedPostalCode);
  // Last values the server accepted, for rollback and to skip no-op saves
  const [saved, setSaved] = useState({
    area: savedArea,
    postalCode: savedPostalCode,
  });
  const [failedField, setFailedField] = useState<"area" | "postalCode" | null>(
    null,
  );
  const autosave = useAutosave();

  /** Without an area, the server takes the one for the postal code. */
  function persist(
    field: "area" | "postalCode",
    next: { area?: string; postalCode: string },
  ) {
    setFailedField(field);
    autosave.save(
      async () => {
        const result = await updatePickupLocationAction({
          postalCode: next.postalCode,
          area: next.area,
        });
        if (!result.ok) return result;
        setArea(result.data.area);
        setSaved({
          area: result.data.area,
          postalCode: next.postalCode.trim(),
        });
        return { ok: true as const, data: undefined };
      },
      () => {
        if (field === "area") setArea(saved.area);
      },
    );
  }

  const postalCodeError =
    failedField === "postalCode" && !autosave.isPending ? autosave.error : null;
  const areaError =
    failedField === "area" && !autosave.isPending ? autosave.error : null;

  return (
    <Card id="pickup" className="scroll-mt-6">
      <Card.Header className="flex-row items-start justify-between gap-4">
        <Card.Title>Pickup location</Card.Title>
        <SaveStatus isPending={autosave.isPending} saved={autosave.saved} />
      </Card.Header>
      <Card.Content className="gap-4">
        <SaveError error={areaError} />
        <Select
          fullWidth
          value={area}
          onChange={(key) => {
            if (typeof key !== "string" || key === area) return;
            setArea(key);
            persist("area", { area: key, postalCode: postalCode.trim() });
          }}
        >
          <Label>Area</Label>
          <Select.Trigger>
            <Select.Value />
            <Select.Indicator />
          </Select.Trigger>
          <Select.Popover>
            <ListBox>
              {areas.map((a) => (
                <ListBox.Item key={a} id={a} textValue={a}>
                  {a}
                  <ListBox.ItemIndicator />
                </ListBox.Item>
              ))}
            </ListBox>
          </Select.Popover>
          <Description>Shown to customers choosing a Maker</Description>
        </Select>
        <TextField
          fullWidth
          name="postalCode"
          autoComplete="postal-code"
          inputMode="numeric"
          maxLength={6}
          value={postalCode}
          onChange={setPostalCode}
          onBlur={() => {
            if (postalCode.trim() === saved.postalCode) return;
            persist("postalCode", { postalCode: postalCode.trim() });
          }}
          isInvalid={Boolean(postalCodeError)}
        >
          <Label>Pickup postal code</Label>
          <Input className="font-mono tabular-nums" />
          <Description>
            Customers see this only after you accept their request. Never your
            street or unit.
          </Description>
          <FieldError>{postalCodeError}</FieldError>
        </TextField>
      </Card.Content>
    </Card>
  );
}
