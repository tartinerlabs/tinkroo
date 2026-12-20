"use client";

import {
  Button,
  Chip,
  ColorSwatchPicker,
  Description,
  Label,
  Modal,
  NumberField,
  TextArea,
  TextField,
  toast,
} from "@heroui/react";
import { RadioButtonGroup } from "@heroui-pro/react";
import type { Colour, Material, MaterialId } from "@web/lib/data/types";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { MAX_QTY, type SavedModel, useCustomerStore } from "./customer-store";
import { ModelTile } from "./model-tile";

/** Matches no swatch, so the picker shows nothing selected yet. */
const NO_COLOUR = "#0000";
const MAX_NOTE = 500;

/**
 * Adds a model to the cart with its own material, colour, quantity and note,
 * or edits the line already there. Mirrors the app's add-to-cart sheet.
 */
export function AddToCartModal({
  model,
  materials,
  colours,
  isOpen,
  onOpenChange,
}: {
  model: SavedModel;
  materials: Material[];
  colours: Colour[];
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
}) {
  const router = useRouter();
  const { cart, upsertLine } = useCustomerStore();
  const existing = cart.find((l) => l.modelId === model.id);
  const [material, setMaterial] = useState<MaterialId>(
    existing?.material ?? materials[0]?.id ?? "pla",
  );
  const [colourId, setColourId] = useState<string | undefined>(
    existing?.colourId ?? colours.find((c) => c.hex === model.hex)?.id,
  );
  const [qty, setQty] = useState(existing?.qty ?? 1);
  const [note, setNote] = useState(existing?.note ?? "");
  const [colourError, setColourError] = useState(false);
  const colour = colours.find((c) => c.id === colourId);

  const add = () => {
    if (!colourId) {
      setColourError(true);
      return;
    }
    upsertLine({
      modelId: model.id,
      model,
      material,
      colourId,
      qty,
      note: note.trim() || undefined,
    });
    onOpenChange(false);
    if (existing) {
      toast.success(`Updated ${model.name}`);
    } else {
      toast.success(`Added ${model.name} to your cart`, {
        actionProps: {
          children: "View cart",
          onPress: () => router.push("/dashboard/cart"),
        },
      });
    }
  };

  return (
    <Modal.Backdrop isOpen={isOpen} onOpenChange={onOpenChange}>
      <Modal.Container size="md" scroll="inside">
        <Modal.Dialog>
          <Modal.CloseTrigger />
          <Modal.Header className="flex-row items-center gap-2">
            <ModelTile model={model} className="size-12" />
            <div className="min-w-0">
              <Modal.Heading className="truncate">{model.name}</Modal.Heading>
              <p className="text-sm text-muted">{model.source}</p>
            </div>
          </Modal.Header>
          <Modal.Body className="flex flex-col gap-6">
            <RadioButtonGroup
              name="material"
              variant="secondary"
              value={material}
              onChange={(v) => setMaterial(v as MaterialId)}
              isRequired
            >
              <Label className="font-semibold">Material</Label>
              {materials.map((m) => (
                <RadioButtonGroup.Item key={m.id} value={m.id}>
                  <RadioButtonGroup.Indicator className="top-1/2 -translate-y-1/2" />
                  <RadioButtonGroup.ItemContent className="pe-6">
                    <span className="flex items-center gap-2">
                      <Label>{m.name}</Label>
                      <span className="sr-only">, </span>
                      <Chip size="sm" variant="soft">
                        {m.tag}
                      </Chip>
                      <span className="sr-only">, </span>
                    </span>
                    <Description>{m.hint}</Description>
                  </RadioButtonGroup.ItemContent>
                </RadioButtonGroup.Item>
              ))}
            </RadioButtonGroup>

            <div className="flex flex-col gap-4">
              <div>
                <span id="colour-label" className="text-sm font-semibold">
                  Colour
                </span>
                <p id="colour-help" className="text-sm text-muted">
                  In stock with Makers near you
                </p>
              </div>
              <ColorSwatchPicker
                size="xl"
                aria-labelledby="colour-label"
                aria-describedby="colour-help"
                value={colour?.hex ?? NO_COLOUR}
                onChange={(value) => {
                  const hex = value.toString("hex").toLowerCase();
                  const picked = colours.find(
                    (c) => c.hex.toLowerCase() === hex,
                  );
                  if (picked) {
                    setColourId(picked.id);
                    setColourError(false);
                  }
                }}
              >
                {colours.map((c) => (
                  <ColorSwatchPicker.Item
                    key={c.id}
                    color={c.hex}
                    aria-label={c.name}
                  >
                    <ColorSwatchPicker.Swatch colorName={c.name} />
                    <ColorSwatchPicker.Indicator />
                  </ColorSwatchPicker.Item>
                ))}
              </ColorSwatchPicker>
              <p
                className={`text-sm ${colourError ? "text-danger" : ""}`}
                aria-live="polite"
              >
                {colour ? (
                  colour.name
                ) : colourError ? (
                  "Choose a colour."
                ) : (
                  <span className="text-muted">No colour chosen</span>
                )}
              </p>
            </div>

            <NumberField
              value={qty}
              onChange={(n) => {
                if (typeof n === "number" && !Number.isNaN(n)) setQty(n);
              }}
              minValue={1}
              maxValue={MAX_QTY}
              name="quantity"
            >
              <Label className="font-semibold">Quantity</Label>
              <NumberField.Group>
                <NumberField.DecrementButton aria-label="Decrease quantity" />
                <NumberField.Input className="w-14 tabular-nums" />
                <NumberField.IncrementButton aria-label="Increase quantity" />
              </NumberField.Group>
            </NumberField>

            <TextField value={note} onChange={setNote}>
              <Label className="font-semibold">Note for the Maker</Label>
              <TextArea rows={3} maxLength={MAX_NOTE} />
              <Description>Optional</Description>
            </TextField>
          </Modal.Body>
          <Modal.Footer>
            <Button slot="close" variant="tertiary">
              Cancel
            </Button>
            <Button onPress={add}>
              {existing ? "Save changes" : "Add to cart"}
            </Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
