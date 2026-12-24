import {
  FieldGroup,
  ListItem,
  Picker,
  Switch,
  Text,
  TextInput,
  useNativeState,
} from "@expo/ui";
import { scrollContentBackground } from "@expo/ui/swift-ui/modifiers";
import { useFieldStyle } from "@mobile/components/field-style";
import { Host, rowView } from "@mobile/components/host";
import {
  type MakerSetup,
  notSaved,
  SaveToolbar,
  SetupFallback,
  saveFailed,
  toNumber,
  useMakerSetup,
} from "@mobile/components/maker-setup";
import { pickPhoto } from "@mobile/lib/photo";
import { useTRPC } from "@mobile/lib/trpc";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  ColourSystem,
  PrinterBrand,
  PrinterPhotos,
  PrinterTechnology,
} from "@web/lib/data/types";
import { Image } from "expo-image";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import { Typography, useThemeColor } from "heroui-native";
import { useState, useTransition } from "react";
import { ActivityIndicator, Alert, Platform, View } from "react-native";

// The same lists as the web form (apps/web/src/lib/data/types.ts).
const PRINTER_BRANDS = [
  "Prusa",
  "Bambu Lab",
  "Creality",
  "Elegoo",
  "Anycubic",
  "Other",
] as const satisfies readonly PrinterBrand[];
const PRINTER_TECHNOLOGIES = [
  "FDM",
  "SLA",
  "MSLA",
  "SLS",
] as const satisfies readonly PrinterTechnology[];
const NOZZLE_SIZES_MM = [0.2, 0.4, 0.6, 0.8] as const;
const COLOUR_SYSTEMS = [
  "AMS",
  "MMU",
  "INDX",
  "Toolchanger",
  "Other",
] as const satisfies readonly ColourSystem[];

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

const DIMENSIONS = ["Width", "Depth", "Height"] as const;

/**
 * Stands in for a saved photo, as the server's SAVED_PHOTO does
 * (apps/web/src/lib/data/types.ts): sent back, it keeps the saved photo.
 */
const SAVED_PHOTO = "saved";

/** SAVED_PHOTO for a photo that's still the saved one. */
const keep = (photo: string | undefined, saved: string | undefined) =>
  photo && photo === saved ? SAVED_PHOTO : photo;

type Printer = MakerSetup["profile"]["printers"][number];

export default function PrinterStepScreen() {
  const { printerId } = useLocalSearchParams<{ printerId: string }>();
  const trpc = useTRPC();
  const setup = useMakerSetup();
  // The setup has only SAVED_PHOTO; the edit form shows the photos themselves
  const photos = useQuery({
    ...trpc.maker.printerPhotos.queryOptions({ id: printerId }),
    enabled: printerId !== "new",
  });
  if (!setup.data) return <SetupFallback setup={setup} />;
  const printer = setup.data.profile.printers.find((p) => p.id === printerId);
  if (printer && !photos.data) return <SetupFallback setup={photos} />;
  return (
    <PrinterForm
      // A fresh form for each printer
      key={printer?.id ?? "new"}
      printer={printer}
      savedPhotos={photos.data ?? undefined}
      models={setup.data.printerModels}
    />
  );
}

function PrinterForm({
  printer,
  savedPhotos,
  models,
}: {
  printer?: Printer;
  /** The printer's saved photos, in full. */
  savedPhotos?: PrinterPhotos;
  models: MakerSetup["printerModels"];
}) {
  const fieldStyle = useFieldStyle();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const background = useThemeColor("background");
  const [accent, danger, fieldForeground, fieldPlaceholder] = useThemeColor([
    "accent",
    "danger",
    "field-foreground",
    "field-placeholder",
  ]);
  const [photos, setPhotos] = useState<PrinterPhotos>(
    savedPhotos ?? { printer: "" },
  );
  // Each refetch signs new links to the same photos, so compare with the
  // links the form started with
  const [startPhotos] = useState(savedPhotos);
  // Photos still being shrunk; saving waits for them
  const [addingPhotos, setAddingPhotos] = useState(0);
  const addingPhoto = (busy: boolean) =>
    setAddingPhotos((n) => n + (busy ? 1 : -1));
  const printerPhoto = usePhotoRow({
    label: "Photo of your printer",
    hint: "Required. The whole printer, so we can see which one it is.",
    value: photos.printer,
    onChange: (uri) => setPhotos((p) => ({ ...p, printer: uri })),
    onBusy: addingPhoto,
  });
  const serialPhoto = usePhotoRow({
    label: "Serial number label",
    hint: "If you can. Usually a sticker on the back or underneath.",
    value: photos.serial,
    onChange: (uri) => setPhotos((p) => ({ ...p, serial: uri })),
    onBusy: addingPhoto,
    canRemove: true,
  });
  const printPhoto = usePhotoRow({
    label: "A print from this printer",
    hint: "Optional. Something you made on it. It shows us whether it prints with filament or resin.",
    value: photos.print,
    onChange: (uri) => setPhotos((p) => ({ ...p, print: uri })),
    onBusy: addingPhoto,
    canRemove: true,
  });
  const [brand, setBrand] = useState<PrinterBrand | "">(printer?.brand ?? "");
  const [pickedModel, setPickedModel] = useState("");
  const model = useNativeState(printer?.model ?? "");
  const nickname = useNativeState(printer?.nickname ?? "");
  const [technology, setTechnology] = useState<PrinterTechnology>(
    printer?.technology ?? "FDM",
  );
  // 0 means not set yet: show an empty field.
  const volume = printer?.buildVolumeMm ?? [0, 0, 0];
  const width = useNativeState(volume[0] > 0 ? String(volume[0]) : "");
  const depth = useNativeState(volume[1] > 0 ? String(volume[1]) : "");
  const height = useNativeState(volume[2] > 0 ? String(volume[2]) : "");
  const dimensions = [width, depth, height];
  const [nozzles, setNozzles] = useState<number[]>(printer?.nozzlesMm ?? []);
  const [multiColour, setMultiColour] = useState(printer?.multiColour ?? false);
  const [colourSystem, setColourSystem] = useState<ColourSystem | "">(
    printer?.colourSystem ?? "",
  );
  const maxColours = useNativeState(
    printer?.maxColours === undefined ? "" : String(printer.maxColours),
  );
  const [multiMaterial, setMultiMaterial] = useState(
    printer?.multiMaterial ?? false,
  );
  const [enclosed, setEnclosed] = useState(printer?.enclosed);
  const layerMin = useNativeState(
    printer?.layerHeightMm ? String(printer.layerHeightMm[0]) : "",
  );
  const layerMax = useNativeState(
    printer?.layerHeightMm ? String(printer.layerHeightMm[1]) : "",
  );
  const [isPending, startTransition] = useTransition();
  const { mutateAsync: addPrinter } = useMutation(
    trpc.maker.addPrinter.mutationOptions(),
  );
  const { mutateAsync: updatePrinter } = useMutation(
    trpc.maker.updatePrinter.mutationOptions(),
  );
  const { mutateAsync: removePrinter } = useMutation(
    trpc.maker.removePrinter.mutationOptions(),
  );

  const brandModels = models.filter((m) => m.brand === brand);
  const field = {
    placeholderTextColor: fieldPlaceholder,
    selectionColor: accent,
    cursorColor: accent,
    style: fieldStyle,
    textStyle: { color: fieldForeground },
  } as const;

  const check = (selected: boolean, label: string) =>
    rowView(
      selected ? (
        <SymbolView
          name={{ ios: "checkmark", android: "check" }}
          size={16}
          weight="semibold"
          tintColor={accent}
          accessibilityLabel={`${label}, selected`}
        />
      ) : undefined,
    );

  const pickModel = (name: string) => {
    setPickedModel(name);
    const picked = brandModels.find((m) => m.name === name);
    if (!picked) return;
    // Fill the build volume from the printer's specs
    model.set(picked.model);
    picked.buildVolumeMm.forEach((mm, i) => {
      dimensions[i].set(String(mm));
    });
  };

  const done = async () => {
    await queryClient.invalidateQueries({
      queryKey: trpc.maker.setup.queryKey(),
    });
    router.back();
  };

  const save = () => {
    if (addingPhotos > 0) return;
    if (!brand) {
      notSaved("Choose your printer's brand.");
      return;
    }
    if (!photos.printer) {
      notSaved("Add a photo of your printer.");
      return;
    }
    const min = toNumber(layerMin.get());
    const max = toNumber(layerMax.get());
    if ((min === undefined) !== (max === undefined)) {
      notSaved(
        "Enter both the smallest and largest layer height, or leave both empty.",
      );
      return;
    }
    const input = {
      brand,
      model: model.get(),
      nickname: nickname.get(),
      technology,
      buildVolumeMm: dimensions.map((d) => toNumber(d.get()) ?? 0) as [
        number,
        number,
        number,
      ],
      nozzlesMm: technology === "FDM" ? nozzles : undefined,
      multiColour,
      colourSystem: multiColour && colourSystem ? colourSystem : undefined,
      maxColours: multiColour ? toNumber(maxColours.get()) : undefined,
      multiMaterial,
      enclosed,
      layerHeightMm:
        min !== undefined && max !== undefined
          ? ([min, max] as [number, number])
          : undefined,
      // A saved photo goes back as SAVED_PHOTO, so the request stays small
      photos: {
        printer: keep(photos.printer, startPhotos?.printer) ?? "",
        serial: keep(photos.serial, startPhotos?.serial),
        print: keep(photos.print, startPhotos?.print),
      },
    };
    startTransition(async () => {
      try {
        const result = printer
          ? await updatePrinter({ id: printer.id, printer: input })
          : await addPrinter(input);
        if (!result.ok) {
          notSaved(result.error);
          return;
        }
        await done();
      } catch (error) {
        saveFailed(error);
      }
    });
  };

  const remove = () => {
    if (!printer) return;
    Alert.alert(
      "Remove this printer?",
      `You won't get requests that only fit ${printer.nickname || (printer.brand === "Other" ? printer.model : `${printer.brand} ${printer.model}`)}. Jobs you've already accepted aren't affected.`,
      [
        { text: "Keep it", style: "cancel" },
        {
          text: "Remove printer",
          style: "destructive",
          onPress: () =>
            startTransition(async () => {
              try {
                const result = await removePrinter({ id: printer.id });
                if (!result.ok) {
                  Alert.alert("Not removed", result.error);
                  return;
                }
                await done();
              } catch (error) {
                saveFailed(error, "Not removed");
              }
            }),
        },
      ],
    );
  };

  return (
    <>
      <Stack.Screen
        options={{ title: printer ? "Edit printer" : "Add a printer" }}
      />
      <SaveToolbar
        label={printer ? "Save" : "Add"}
        onPress={save}
        disabled={isPending || addingPhotos > 0}
      />
      <Host seedColor={accent} style={{ flex: 1 }}>
        <FieldGroup
          style={{ backgroundColor: background }}
          modifiers={
            Platform.OS === "ios"
              ? [scrollContentBackground("hidden")]
              : undefined
          }
        >
          <FieldGroup.Section title="Photos for our check">
            {printerPhoto}
            {serialPhoto}
            {printPhoto}
            <FieldGroup.SectionFooter>
              <Text>
                Only the Tinkroo team sees these, to check your printer is real.
                Customers never see them.
              </Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>

          <FieldGroup.Section title="Brand">
            <Picker
              selectedValue={brand}
              onValueChange={(value: PrinterBrand | "") => {
                setBrand(value);
                setPickedModel("");
              }}
              accessibilityLabel="Brand"
            >
              {brand === "" ? (
                <Picker.Item label="Choose a brand" value="" />
              ) : null}
              {PRINTER_BRANDS.map((b) => (
                <Picker.Item key={b} label={b} value={b} />
              ))}
            </Picker>
          </FieldGroup.Section>

          <FieldGroup.Section title="Model">
            {brandModels.length > 0 ? (
              <Picker
                selectedValue={pickedModel}
                onValueChange={pickModel}
                accessibilityLabel="Pick a model from the list"
              >
                <Picker.Item label="Pick from the list" value="" />
                {brandModels.map((m) => (
                  <Picker.Item key={m.name} label={m.model} value={m.name} />
                ))}
              </Picker>
            ) : null}
            <TextInput
              {...field}
              value={model}
              maxLength={60}
              autoCorrect={false}
              placeholder={brandModels[0]?.model ?? "CORE One+"}
              accessibilityLabel="Model"
            />
            <FieldGroup.SectionFooter>
              <Text>
                {brandModels.length > 0
                  ? "Pick from the list or type it."
                  : "Type your printer's model."}
              </Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>

          <FieldGroup.Section title="Nickname (optional)">
            <TextInput
              {...field}
              value={nickname}
              maxLength={40}
              placeholder="Printer 01"
              accessibilityLabel="Nickname"
            />
            <FieldGroup.SectionFooter>
              <Text>Helps you tell your printers apart. Only you see it.</Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>

          <FieldGroup.Section title="How it prints">
            {PRINTER_TECHNOLOGIES.map((t) => (
              <ListItem
                key={t}
                onPress={() => setTechnology(t)}
                supportingText={TECHNOLOGY_HINT[t]}
                trailing={check(technology === t, TECHNOLOGY_TITLE[t])}
              >
                {TECHNOLOGY_TITLE[t]}
              </ListItem>
            ))}
          </FieldGroup.Section>

          <FieldGroup.Section title="Build volume (mm)">
            {DIMENSIONS.map((label, i) => (
              <TextInput
                key={label}
                {...field}
                value={dimensions[i]}
                keyboardType="number-pad"
                maxLength={4}
                placeholder={`${label} in mm`}
                accessibilityLabel={`${label} in millimetres`}
              />
            ))}
            <FieldGroup.SectionFooter>
              <Text>
                The largest object your printer can make in one piece. Filled in
                when you pick a model from the list. Change it if yours is
                modified. Use the printable area, not the outside size.
              </Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>

          <FieldGroup.Section title="Colours in one print">
            <ListItem
              onPress={() => setMultiColour(false)}
              trailing={check(!multiColour, "One colour")}
            >
              One colour
            </ListItem>
            <ListItem
              onPress={() => setMultiColour(true)}
              supportingText="It changes colour during a print, like with an AMS or MMU."
              trailing={check(multiColour, "Several colours")}
            >
              Several colours
            </ListItem>
          </FieldGroup.Section>

          {multiColour ? (
            <FieldGroup.Section title="Colour changer (optional)">
              <Picker
                selectedValue={colourSystem}
                onValueChange={(value: ColourSystem | "") =>
                  setColourSystem(value)
                }
                accessibilityLabel="Colour changer"
              >
                <Picker.Item label="Not set" value="" />
                {COLOUR_SYSTEMS.map((c) => (
                  <Picker.Item key={c} label={c} value={c} />
                ))}
              </Picker>
              <TextInput
                {...field}
                value={maxColours}
                keyboardType="number-pad"
                maxLength={2}
                placeholder="Most colours at once (optional)"
                accessibilityLabel="Most colours at once"
              />
            </FieldGroup.Section>
          ) : null}

          {technology === "FDM" ? (
            <FieldGroup.Section title="Nozzle sizes you have (optional)">
              {NOZZLE_SIZES_MM.map((n) => {
                const on = nozzles.includes(n);
                return (
                  <ListItem
                    key={n}
                    onPress={() =>
                      setNozzles((prev) =>
                        on ? prev.filter((x) => x !== n) : [...prev, n],
                      )
                    }
                    trailing={check(on, `${n} mm`)}
                  >
                    {`${n} mm`}
                  </ListItem>
                );
              })}
            </FieldGroup.Section>
          ) : null}

          <FieldGroup.Section title="More details (optional)">
            <Switch
              label="Prints two or more materials in one model"
              value={multiMaterial}
              onValueChange={setMultiMaterial}
            />
            <ListItem
              onPress={() =>
                setEnclosed(enclosed === false ? undefined : false)
              }
              trailing={check(enclosed === false, "Open")}
            >
              Open printer
            </ListItem>
            <ListItem
              onPress={() => setEnclosed(enclosed === true ? undefined : true)}
              trailing={check(enclosed === true, "Enclosed")}
            >
              Enclosed printer
            </ListItem>
            <FieldGroup.SectionFooter>
              <Text>
                Two materials: for example PLA with TPU, or with a support
                material.
              </Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>

          <FieldGroup.Section title="Layer height in mm (optional)">
            <TextInput
              {...field}
              value={layerMin}
              keyboardType="decimal-pad"
              maxLength={4}
              placeholder="Thinnest layer, like 0.08"
              accessibilityLabel="Thinnest layer in millimetres"
            />
            <TextInput
              {...field}
              value={layerMax}
              keyboardType="decimal-pad"
              maxLength={4}
              placeholder="Thickest layer, like 0.30"
              accessibilityLabel="Thickest layer in millimetres"
            />
          </FieldGroup.Section>

          {printer ? (
            <FieldGroup.Section>
              <ListItem onPress={isPending ? undefined : remove}>
                <Text textStyle={{ color: danger }}>Remove printer</Text>
              </ListItem>
            </FieldGroup.Section>
          ) : null}
        </FieldGroup>
      </Host>
    </>
  );
}

/**
 * One photo: take it or choose it, shrunk before it's kept. A hook, not a
 * component: a section on Android only draws a row properly when the ListItem
 * is its direct child.
 */
function usePhotoRow({
  label,
  hint,
  value,
  onChange,
  onBusy,
  canRemove,
}: {
  label: string;
  hint: string;
  value?: string;
  onChange: (uri: string) => void;
  /** True while a photo is being picked and shrunk. */
  onBusy: (busy: boolean) => void;
  /** Optional photos can be taken out; "" clears a saved one. */
  canRemove?: boolean;
}) {
  const muted = useThemeColor("muted");
  const [isPending, startTransition] = useTransition();

  const pick = (source: "camera" | "library") => {
    onBusy(true);
    startTransition(async () => {
      try {
        const photo = await pickPhoto(source);
        if (photo) onChange(photo);
      } catch {
        Alert.alert(
          "Couldn’t add the photo",
          "Try again, or choose another photo.",
        );
      } finally {
        onBusy(false);
      }
    });
  };

  const choose = () =>
    Alert.alert(label, undefined, [
      { text: "Take a photo", onPress: () => pick("camera") },
      { text: "Choose from library", onPress: () => pick("library") },
      ...(value && canRemove
        ? [
            {
              text: "Remove photo",
              style: "destructive" as const,
              onPress: () => onChange(""),
            },
          ]
        : []),
      { text: "Cancel", style: "cancel" },
    ]);

  return (
    <ListItem
      onPress={isPending ? undefined : choose}
      leading={rowView(
        isPending ? (
          <View className="size-14 items-center justify-center rounded-lg bg-default">
            <ActivityIndicator accessibilityLabel="Adding the photo" />
          </View>
        ) : value ? (
          <Image
            source={value}
            accessible={false}
            contentFit="cover"
            style={{ width: 56, height: 56, borderRadius: 8 }}
          />
        ) : (
          <View
            accessible={false}
            className="size-14 items-center justify-center rounded-lg bg-default"
          >
            <SymbolView
              name={{ ios: "camera", android: "photo_camera" }}
              size={20}
              tintColor={muted}
            />
          </View>
        ),
      )}
      supportingText={hint}
      trailing={rowView(
        <Typography className="text-link">
          {value ? "Change" : "Add"}
        </Typography>,
      )}
    >
      {label}
    </ListItem>
  );
}
