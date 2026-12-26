"use client";

import {
  Button,
  Chip,
  ColorSwatchPicker,
  Description,
  Label,
  Modal,
  NumberField,
  Spinner,
  TextArea,
  TextField,
  toast,
} from "@heroui/react";
import { RadioButtonGroup } from "@heroui-pro/react";
import { isRedirect } from "@web/components/is-redirect";
import type {
  Colour,
  Material,
  MaterialId,
  SavedModel,
  UploadedFile,
} from "@web/lib/data/types";
import { formatBytes } from "@web/lib/format";
import { FileUp } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { useCustomerStore } from "./customer-store";
import { MAX_QTY } from "./limits";
import { ModelTile } from "./model-tile";
import { MODEL_FILE_TYPES, uploadModelFile } from "./model-upload";

/** Matches no swatch, so the picker shows nothing selected yet. */
const NO_COLOUR = "#0000";
/** The longest note the server keeps. */
const MAX_NOTE = 300;
/** How close to the limit the characters left start to show. */
const NOTE_WARNING = 50;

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
  const { loggedIn, cart, upsertLine, usual } = useCustomerStore();
  const existing = cart.find((l) => l.modelId === model.id);
  const [material, setMaterial] = useState<MaterialId>(
    existing?.material ?? usual?.usualMaterial ?? materials[0]?.id ?? "pla",
  );
  const [colourId, setColourId] = useState<string | undefined>(
    existing?.colourId ??
      // Their usual colour only counts while a Maker has it
      colours.find((c) => c.id === usual?.usualColourId)?.id ??
      colours.find((c) => c.hex === model.hex)?.id,
  );
  const [qty, setQty] = useState(existing?.qty ?? 1);
  const [note, setNote] = useState((existing?.note ?? "").slice(0, MAX_NOTE));
  const [colourError, setColourError] = useState(false);
  const [file, setFile] = useState<UploadedFile | undefined>(existing?.file);
  const [fileError, setFileError] = useState<string>();
  const [isPending, startTransition] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);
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
      file,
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

  const pick = (picked: File) => {
    setFileError(undefined);
    startTransition(async () => {
      try {
        const result = await uploadModelFile(picked);
        if ("error" in result) setFileError(result.error);
        else setFile(result.file);
      } catch (e) {
        if (isRedirect(e)) throw e;
        setFileError(
          "Your file didn't upload. Check your connection and try again.",
        );
      }
    });
  };

  return (
    // While the file uploads, the modal stays open so the upload isn't lost.
    <Modal.Backdrop
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!isPending) onOpenChange(open);
      }}
      isDismissable={!isPending}
      isKeyboardDismissDisabled={isPending}
    >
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
            <div className="flex flex-col gap-2">
              <span className="text-sm font-semibold">Model file</span>
              {/* Files are kept with the account: a guest adds it after login. */}
              {loggedIn ? (
                <>
                  <input
                    ref={fileInput}
                    type="file"
                    accept={MODEL_FILE_TYPES}
                    className="sr-only"
                    tabIndex={-1}
                    aria-hidden="true"
                    onChange={(e) => {
                      const picked = e.target.files?.[0];
                      if (picked) pick(picked);
                      e.target.value = "";
                    }}
                  />
                  <Button
                    variant="outline"
                    fullWidth
                    isDisabled={isPending}
                    aria-describedby="file-help"
                    onPress={() => fileInput.current?.click()}
                    className="h-auto flex-col gap-1 py-4"
                  >
                    {isPending ? (
                      <>
                        <Spinner color="current" size="sm" />
                        <span>Uploading your file…</span>
                      </>
                    ) : file ? (
                      <>
                        <span className="break-all">{file.name}</span>
                        <span className="text-sm font-normal text-muted tabular-nums">
                          {formatBytes(file.sizeBytes)} · Choose another
                        </span>
                      </>
                    ) : (
                      <>
                        <FileUp className="size-6" />
                        <span>Choose a file</span>
                      </>
                    )}
                  </Button>
                </>
              ) : null}
              <p
                id="file-help"
                className={`text-sm ${fileError ? "text-danger" : "text-muted"}`}
                aria-live="polite"
              >
                {fileError ??
                  (file
                    ? "Only the Maker who accepts your order can download it."
                    : loggedIn
                      ? "STL, 3MF or OBJ, up to 100 MB. You can also add it later from your cart."
                      : "Log in, then add the model file from your cart.")}
              </p>
            </div>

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
                  Colours Makers have in stock. Not every colour comes in every
                  material.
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
              <Description className="tabular-nums">
                {note.length >= MAX_NOTE
                  ? `That's the longest a note can be: ${MAX_NOTE} characters.`
                  : note.length >= MAX_NOTE - NOTE_WARNING
                    ? `Characters left: ${MAX_NOTE - note.length}`
                    : "Optional"}
              </Description>
            </TextField>
          </Modal.Body>
          <Modal.Footer>
            <Button slot="close" variant="tertiary" isDisabled={isPending}>
              Cancel
            </Button>
            <Button onPress={add} isDisabled={isPending}>
              {existing ? "Save changes" : "Add to cart"}
            </Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
