"use client";

import {
  Alert,
  Button,
  buttonVariants,
  Checkbox,
  CheckboxGroup,
  ComboBox,
  Description,
  Disclosure,
  FieldError,
  Fieldset,
  Form,
  Input,
  Label,
  ListBox,
  NumberField,
  Radio,
  RadioGroup,
  Select,
  TextField,
} from "@heroui/react";
import { addPrinterAction, updatePrinterAction } from "@web/lib/actions";
import {
  COLOUR_SYSTEMS,
  type ColourSystem,
  NOZZLE_SIZES_MM,
  PRINTER_BRANDS,
  PRINTER_TECHNOLOGIES,
  type Printer,
  type PrinterBrand,
  type PrinterModel,
  type PrinterPhotos,
  type PrinterTechnology,
  SAVED_PHOTO,
} from "@web/lib/data/types";
import { shrinkPhoto } from "@web/lib/shrink-photo";
import { Camera } from "lucide-react";
import type { Route } from "next";
import Image from "next/image";
import NextLink from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useRef, useState, useTransition } from "react";

type Mm = [number, number, number];

type Props = {
  /** The printer to edit; leave out to add a new one. */
  printer?: Printer;
  /** The printer's saved photos, in full. */
  savedPhotos?: PrinterPhotos;
  models: PrinterModel[];
  /** Where to go after saving. */
  next: Route;
  cancelHref: Route;
};

const DIMENSIONS = ["Width", "Depth", "Height"] as const;

/** Plain words for each way of printing, with the usual name after. */
const TECHNOLOGY_TITLE: Record<PrinterTechnology, string> = {
  FDM: "Filament (FDM)",
  SLA: "Resin, laser (SLA)",
  MSLA: "Resin, screen (MSLA)",
  SLS: "Powder (SLS)",
};

const TECHNOLOGY_HINT: Record<PrinterTechnology, string> = {
  FDM: "Melts filament from a spool",
  SLA: "Cures liquid resin with a laser",
  MSLA: "Cures liquid resin with a screen",
  SLS: "Fuses powder with a laser",
};

const LAYER_FORMAT = { minimumFractionDigits: 2, maximumFractionDigits: 2 };

/** SAVED_PHOTO for a photo that's still the saved one. */
const keep = (photo: string, saved?: string) =>
  photo && photo === saved ? SAVED_PHOTO : photo;

const blank = (v?: number) => v ?? Number.NaN;
const unset = (v: number) => (Number.isNaN(v) ? undefined : v);

export function PrinterForm({
  printer,
  savedPhotos,
  models,
  next,
  cancelHref,
}: Props) {
  const [brand, setBrand] = useState<PrinterBrand | null>(
    printer?.brand ?? null,
  );
  const [model, setModel] = useState(printer?.model ?? "");
  const [nickname, setNickname] = useState(printer?.nickname ?? "");
  const [technology, setTechnology] = useState<PrinterTechnology>(
    printer?.technology ?? "FDM",
  );
  // 0 means not set yet: show an empty field.
  const [mm, setMm] = useState<Mm>(
    () =>
      (printer?.buildVolumeMm ?? [0, 0, 0]).map((v) =>
        v > 0 ? v : Number.NaN,
      ) as Mm,
  );
  const [nozzles, setNozzles] = useState(
    (printer?.nozzlesMm ?? []).map(String),
  );
  const [multiColour, setMultiColour] = useState(printer?.multiColour ?? false);
  const [colourSystem, setColourSystem] = useState<ColourSystem | null>(
    printer?.colourSystem ?? null,
  );
  const [maxColours, setMaxColours] = useState(blank(printer?.maxColours));
  const [multiMaterial, setMultiMaterial] = useState(
    printer?.multiMaterial ?? false,
  );
  const [enclosure, setEnclosure] = useState(
    printer?.enclosed === undefined
      ? ""
      : printer.enclosed
        ? "enclosed"
        : "open",
  );
  const [layerMin, setLayerMin] = useState(blank(printer?.layerHeightMm?.[0]));
  const [layerMax, setLayerMax] = useState(blank(printer?.layerHeightMm?.[1]));
  // "" means none (and clears a saved one)
  const [photos, setPhotos] = useState<Required<PrinterPhotos>>({
    printer: savedPhotos?.printer ?? "",
    serial: savedPhotos?.serial ?? "",
    print: savedPhotos?.print ?? "",
  });
  // Photos still being shrunk; saving waits for them
  const [addingPhotos, setAddingPhotos] = useState(0);
  const addingPhoto = (busy: boolean) =>
    setAddingPhotos((n) => n + (busy ? 1 : -1));
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  const brandModels = models.filter((m) => m.brand === brand);

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // Wait for a photo that's still being added
    if (addingPhotos > 0) return;
    setError(null);
    if (!brand) {
      setError("Choose your printer's brand.");
      return;
    }
    if (Number.isNaN(layerMin) !== Number.isNaN(layerMax)) {
      setError(
        "Enter both the smallest and largest layer height, or leave both empty.",
      );
      return;
    }
    if (!photos.printer) {
      setError("Add a photo of your printer.");
      return;
    }
    const input = {
      brand,
      model,
      nickname,
      technology,
      buildVolumeMm: mm.map((v) => (Number.isNaN(v) ? 0 : v)) as Mm,
      nozzlesMm: technology === "FDM" ? nozzles.map(Number) : undefined,
      multiColour,
      colourSystem: multiColour ? (colourSystem ?? undefined) : undefined,
      maxColours: multiColour ? unset(maxColours) : undefined,
      multiMaterial,
      enclosed: enclosure === "" ? undefined : enclosure === "enclosed",
      layerHeightMm: Number.isNaN(layerMin)
        ? undefined
        : ([layerMin, layerMax] as [number, number]),
      // A saved photo goes back as SAVED_PHOTO, so the request stays small
      photos: {
        printer: keep(photos.printer, savedPhotos?.printer),
        serial: keep(photos.serial, savedPhotos?.serial),
        print: keep(photos.print, savedPhotos?.print),
      },
    };
    startTransition(async () => {
      try {
        const result = printer
          ? await updatePrinterAction(printer.id, input)
          : await addPrinterAction(input);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        router.push(next);
      } catch {
        setError("Check your connection and try again.");
      }
    });
  }

  return (
    <Form onSubmit={submit} className="flex flex-col gap-6">
      <Fieldset>
        <Fieldset.Legend>Which printer</Fieldset.Legend>
        <Fieldset.Group className="flex flex-col gap-4">
          <Select
            name="brand"
            placeholder="Choose a brand"
            value={brand}
            onChange={(key) => {
              if (typeof key !== "string") return;
              setBrand(key as PrinterBrand);
            }}
            isRequired
            className="max-w-xs"
            fullWidth
          >
            <Label>Brand</Label>
            <Select.Trigger>
              <Select.Value />
              <Select.Indicator />
            </Select.Trigger>
            <FieldError />
            <Select.Popover>
              <ListBox>
                {PRINTER_BRANDS.map((b) => (
                  <ListBox.Item key={b} id={b} textValue={b}>
                    {b}
                    <ListBox.ItemIndicator />
                  </ListBox.Item>
                ))}
              </ListBox>
            </Select.Popover>
          </Select>

          {brandModels.length > 0 ? (
            <ComboBox
              name="model"
              allowsCustomValue
              inputValue={model}
              onInputChange={setModel}
              onSelectionChange={(key) => {
                // Fill the build volume from the printer's specs
                const picked = brandModels.find((m) => m.name === key);
                if (picked) setMm(picked.buildVolumeMm);
              }}
              isRequired
              className="max-w-md"
              fullWidth
            >
              <Label>Model</Label>
              <ComboBox.InputGroup>
                <Input />
                <ComboBox.Trigger />
              </ComboBox.InputGroup>
              <Description>
                Pick from the list or type it, for example{" "}
                {brandModels[0].model}.
              </Description>
              <FieldError />
              <ComboBox.Popover>
                <ListBox>
                  {brandModels.map((m) => (
                    <ListBox.Item key={m.name} id={m.name} textValue={m.model}>
                      {m.model}
                      <ListBox.ItemIndicator />
                    </ListBox.Item>
                  ))}
                </ListBox>
              </ComboBox.Popover>
            </ComboBox>
          ) : (
            <TextField
              name="model"
              value={model}
              onChange={setModel}
              isRequired
              maxLength={60}
              className="max-w-md"
              fullWidth
            >
              <Label>Model</Label>
              <Input placeholder="CORE One+" />
              <FieldError />
            </TextField>
          )}

          <TextField
            name="nickname"
            value={nickname}
            onChange={setNickname}
            maxLength={40}
            className="max-w-xs"
            fullWidth
          >
            <Label>Nickname (optional)</Label>
            <Input placeholder="Printer 01" />
            <Description>
              Helps you tell your printers apart. Only you see it.
            </Description>
            <FieldError />
          </TextField>

          <RadioGroup
            name="technology"
            value={technology}
            onChange={(v) => setTechnology(v as PrinterTechnology)}
            isRequired
          >
            <Label>How it prints</Label>
            {PRINTER_TECHNOLOGIES.map((t) => (
              <Radio key={t} value={t}>
                <Radio.Content>
                  <Radio.Control>
                    <Radio.Indicator />
                  </Radio.Control>
                  {TECHNOLOGY_TITLE[t]}
                </Radio.Content>
                <Description>{TECHNOLOGY_HINT[t]}</Description>
              </Radio>
            ))}
          </RadioGroup>
        </Fieldset.Group>
      </Fieldset>

      <Fieldset>
        <Fieldset.Legend>Build volume</Fieldset.Legend>
        <Fieldset.Group className="flex flex-row flex-wrap gap-2">
          {DIMENSIONS.map((label, i) => (
            <NumberField
              key={label}
              name={label.toLowerCase()}
              value={mm[i]}
              onChange={(v) =>
                setMm((prev) => prev.map((x, j) => (j === i ? v : x)) as Mm)
              }
              minValue={1}
              isRequired
              formatOptions={{
                style: "unit",
                unit: "millimeter",
                maximumFractionDigits: 0,
              }}
              className="w-36"
            >
              <Label>{label}</Label>
              <NumberField.Group>
                <NumberField.Input className="font-mono tabular-nums" />
              </NumberField.Group>
              <FieldError />
            </NumberField>
          ))}
        </Fieldset.Group>
        <Description>
          Filled in when you pick a model from the list. Change it if yours is
          modified. Use the printable area, not the outside size.
        </Description>
      </Fieldset>

      <Disclosure>
        <Disclosure.Heading>
          <Disclosure.Trigger className="min-h-11 font-medium text-link">
            What's build volume?
            <Disclosure.Indicator />
          </Disclosure.Trigger>
        </Disclosure.Heading>
        <Disclosure.Content>
          <Disclosure.Body className="max-w-xl text-sm text-default-soft-foreground">
            The largest object your printer can make in one piece, as width,
            depth and height. A model bigger than this in any direction won't be
            sent to you, unless another of your printers fits it.
          </Disclosure.Body>
        </Disclosure.Content>
      </Disclosure>

      <Fieldset>
        <Fieldset.Legend>Colours</Fieldset.Legend>
        <Fieldset.Group className="flex flex-col gap-4">
          <RadioGroup
            name="colours"
            value={multiColour ? "multi" : "single"}
            onChange={(v) => setMultiColour(v === "multi")}
          >
            <Label>Colours in one print</Label>
            <Radio value="single">
              <Radio.Content>
                <Radio.Control>
                  <Radio.Indicator />
                </Radio.Control>
                One colour
              </Radio.Content>
            </Radio>
            <Radio value="multi">
              <Radio.Content>
                <Radio.Control>
                  <Radio.Indicator />
                </Radio.Control>
                Several colours
              </Radio.Content>
              <Description>
                It changes colour during a print, like with an AMS or MMU.
              </Description>
            </Radio>
          </RadioGroup>

          {multiColour && (
            <div className="flex flex-row flex-wrap items-start gap-2">
              <Select
                name="colourSystem"
                placeholder="Choose one"
                value={colourSystem}
                onChange={(key) => {
                  if (typeof key !== "string") return;
                  setColourSystem(key as ColourSystem);
                }}
                className="w-56"
              >
                <Label>Colour changer (optional)</Label>
                <Select.Trigger>
                  <Select.Value />
                  <Select.Indicator />
                </Select.Trigger>
                <Select.Popover>
                  <ListBox>
                    {COLOUR_SYSTEMS.map((c) => (
                      <ListBox.Item key={c} id={c} textValue={c}>
                        {c}
                        <ListBox.ItemIndicator />
                      </ListBox.Item>
                    ))}
                  </ListBox>
                </Select.Popover>
              </Select>
              <NumberField
                name="maxColours"
                value={maxColours}
                onChange={setMaxColours}
                minValue={2}
                maxValue={16}
                formatOptions={{ maximumFractionDigits: 0 }}
                className="w-56"
              >
                <Label>Most colours at once (optional)</Label>
                <NumberField.Group>
                  <NumberField.Input className="font-mono tabular-nums" />
                </NumberField.Group>
                <FieldError />
              </NumberField>
            </div>
          )}
        </Fieldset.Group>
      </Fieldset>

      <Fieldset>
        <Fieldset.Legend>Photos for our check</Fieldset.Legend>
        <Description>
          Only the Tinkroo team sees these, to check your printer is real.
          Customers never see them.
        </Description>
        <Fieldset.Group className="flex flex-col gap-4">
          <PhotoSlot
            label="Photo of your printer (required)"
            hint="The whole printer, so we can see which one it is."
            value={photos.printer}
            onChange={(printer) => setPhotos((p) => ({ ...p, printer }))}
            onBusy={addingPhoto}
          />
          <PhotoSlot
            label="Serial number label (if you can)"
            hint="Usually a sticker on the back or underneath."
            value={photos.serial}
            onChange={(serial) => setPhotos((p) => ({ ...p, serial }))}
            onBusy={addingPhoto}
          />
          <PhotoSlot
            label="A print from this printer (optional)"
            hint="Something you made on it. It shows us whether it prints with filament or resin."
            value={photos.print}
            onChange={(print) => setPhotos((p) => ({ ...p, print }))}
            onBusy={addingPhoto}
          />
        </Fieldset.Group>
      </Fieldset>

      <Fieldset>
        <Fieldset.Legend>More details (optional)</Fieldset.Legend>
        <Fieldset.Group className="flex flex-col gap-4">
          {technology === "FDM" && (
            <CheckboxGroup name="nozzles" value={nozzles} onChange={setNozzles}>
              <Label>Nozzle sizes you have</Label>
              <div className="flex flex-row flex-wrap gap-4">
                {NOZZLE_SIZES_MM.map((n) => (
                  <Checkbox key={n} value={String(n)}>
                    <Checkbox.Content>
                      <Checkbox.Control>
                        <Checkbox.Indicator />
                      </Checkbox.Control>
                      <span className="font-mono tabular-nums">{n} mm</span>
                    </Checkbox.Content>
                  </Checkbox>
                ))}
              </div>
            </CheckboxGroup>
          )}

          <Checkbox isSelected={multiMaterial} onChange={setMultiMaterial}>
            <Checkbox.Content>
              <Checkbox.Control>
                <Checkbox.Indicator />
              </Checkbox.Control>
              Prints two or more materials in one model
            </Checkbox.Content>
            <Description>
              For example PLA with TPU, or with a support material.
            </Description>
          </Checkbox>

          <RadioGroup
            name="enclosure"
            value={enclosure}
            onChange={setEnclosure}
            orientation="horizontal"
          >
            <Label>Enclosure</Label>
            <Radio value="open">
              <Radio.Content>
                <Radio.Control>
                  <Radio.Indicator />
                </Radio.Control>
                Open
              </Radio.Content>
            </Radio>
            <Radio value="enclosed">
              <Radio.Content>
                <Radio.Control>
                  <Radio.Indicator />
                </Radio.Control>
                Enclosed
              </Radio.Content>
            </Radio>
          </RadioGroup>

          <div className="flex flex-col gap-2">
            <div className="flex flex-row flex-wrap gap-2">
              {(
                [
                  ["Thinnest layer", layerMin, setLayerMin],
                  ["Thickest layer", layerMax, setLayerMax],
                ] as const
              ).map(([label, value, onChange]) => (
                <NumberField
                  key={label}
                  name={label}
                  value={value}
                  onChange={onChange}
                  minValue={0.01}
                  maxValue={1}
                  step={0.01}
                  formatOptions={LAYER_FORMAT}
                  aria-describedby="layer-unit"
                  className="w-40"
                >
                  <Label>{label}</Label>
                  <NumberField.Group>
                    <NumberField.Input className="font-mono tabular-nums" />
                  </NumberField.Group>
                  <FieldError />
                </NumberField>
              ))}
            </div>
            <Description id="layer-unit">
              In millimetres, for example 0.08 to 0.30.
            </Description>
          </div>
        </Fieldset.Group>
      </Fieldset>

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
        <Button
          type="submit"
          isPending={isPending}
          isDisabled={addingPhotos > 0}
        >
          {printer ? "Save printer" : "Add printer"}
        </Button>
        <NextLink
          href={cancelHref}
          className={buttonVariants({ variant: "outline" })}
        >
          Cancel
        </NextLink>
      </div>
    </Form>
  );
}

/** One photo: a thumbnail once added, with Change and Remove. */
function PhotoSlot({
  label,
  hint,
  value,
  onChange,
  onBusy,
}: {
  label: string;
  hint: string;
  /** Data or https URL; "" when there's no photo. */
  value: string;
  onChange: (value: string) => void;
  /** True while a picked photo is being shrunk. */
  onBusy: (busy: boolean) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const name = label.replace(/ \(.*\)$/, "").toLowerCase();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function pick(file?: File) {
    if (!file) return;
    setError(null);
    onBusy(true);
    startTransition(async () => {
      try {
        onChange(await shrinkPhoto(file));
      } catch {
        setError("We couldn't open this photo. Try a JPEG or PNG.");
      } finally {
        onBusy(false);
      }
    });
  }

  return (
    <div className="flex items-start gap-4">
      <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-default-soft">
        {value ? (
          <Image
            src={value}
            alt={label}
            width={80}
            height={80}
            unoptimized
            className="size-full object-cover"
          />
        ) : (
          <Camera aria-hidden="true" className="size-6 text-muted" />
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="font-medium">{label}</p>
        <p className="text-sm text-muted">{hint}</p>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div className="mt-1 flex gap-2">
          <Button
            size="sm"
            variant="outline"
            aria-label={`${value ? "Change" : "Add"} ${name}`}
            isPending={isPending}
            onPress={() => input.current?.click()}
          >
            {value ? "Change" : "Add photo"}
          </Button>
          {value && (
            <Button
              size="sm"
              variant="ghost"
              aria-label={`Remove ${name}`}
              isDisabled={isPending}
              onPress={() => onChange("")}
            >
              Remove
            </Button>
          )}
        </div>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          pick(e.target.files?.[0]);
          // Picking the same file again still fires
          e.target.value = "";
        }}
      />
    </div>
  );
}
