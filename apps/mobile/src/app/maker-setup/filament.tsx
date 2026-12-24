import { FieldGroup, ListItem, Switch, Text } from "@expo/ui";
import { scrollContentBackground } from "@expo/ui/swift-ui/modifiers";
import { Host, rowView } from "@mobile/components/host";
import {
  type MakerSetup,
  notSaved,
  SaveToolbar,
  SetupFallback,
  STEP_COPY,
  saveFailed,
  useAfterSave,
  useMakerSetup,
} from "@mobile/components/maker-setup";
import { useTRPC } from "@mobile/lib/trpc";
import { useMutation } from "@tanstack/react-query";
import { SymbolView } from "expo-symbols";
import { useThemeColor } from "heroui-native";
import { useState, useTransition } from "react";
import { Platform, View } from "react-native";

type Row = { on: boolean; colourIds: string[] };

/** "A, B and C". */
const andList = (items: string[]) =>
  items.length > 1
    ? `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`
    : (items[0] ?? "");

export default function FilamentStepScreen() {
  const setup = useMakerSetup();
  if (!setup.data) return <SetupFallback setup={setup} />;
  return <FilamentForm setup={setup.data} />;
}

function FilamentForm({ setup }: { setup: MakerSetup }) {
  const trpc = useTRPC();
  const afterSave = useAfterSave();
  const background = useThemeColor("background");
  const accent = useThemeColor("accent");
  const { materials } = setup.options;
  const { stock } = setup.profile;

  const colours = setup.options.palette;

  const [rows, setRows] = useState<Record<string, Row>>(() =>
    Object.fromEntries(
      materials.map((m) => {
        const ids =
          stock.find((s) => s.material === m.id)?.colours.map((c) => c.id) ??
          [];
        return [m.id, { on: ids.length > 0, colourIds: ids }];
      }),
    ),
  );
  const [isPending, startTransition] = useTransition();
  const { mutateAsync: saveFilament } = useMutation(
    trpc.maker.saveFilament.mutationOptions(),
  );

  const update = (id: string, row: Partial<Row>) =>
    setRows((r) => ({ ...r, [id]: { ...r[id], ...row } }));

  const matched = materials
    .filter((m) => rows[m.id].on && rows[m.id].colourIds.length > 0)
    .map((m) => ({ name: m.name, count: rows[m.id].colourIds.length }));

  const save = () =>
    startTransition(async () => {
      try {
        const result = await saveFilament(
          materials.map((m) => ({
            material: m.id,
            colourIds: rows[m.id].on ? rows[m.id].colourIds : [],
          })),
        );
        if (!result.ok) {
          notSaved(result.error);
          return;
        }
        await afterSave("filament");
      } catch (error) {
        saveFailed(error);
      }
    });

  return (
    <>
      <SaveToolbar onPress={save} disabled={isPending} />
      <Host seedColor={accent} style={{ flex: 1 }}>
        <FieldGroup
          style={{ backgroundColor: background }}
          modifiers={
            Platform.OS === "ios"
              ? [scrollContentBackground("hidden")]
              : undefined
          }
        >
          <FieldGroup.Section>
            <FieldGroup.SectionFooter>
              <Text>{STEP_COPY.filament.active}</Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>

          {materials.map((m) => {
            const row = rows[m.id];
            return (
              <FieldGroup.Section key={m.id}>
                <Switch
                  label={m.name}
                  value={row.on}
                  onValueChange={(on) => update(m.id, { on })}
                />
                {row.on
                  ? colours.map((c) => {
                      const picked = row.colourIds.includes(c.id);
                      return (
                        <ListItem
                          key={c.id}
                          onPress={() =>
                            update(m.id, {
                              colourIds: picked
                                ? row.colourIds.filter((id) => id !== c.id)
                                : [...row.colourIds, c.id],
                            })
                          }
                          leading={rowView(
                            <View
                              accessible={false}
                              className="size-5 rounded-full border border-border"
                              // The filament's own colour (data, not a theme colour).
                              style={{ backgroundColor: c.hex }}
                            />,
                          )}
                          trailing={rowView(
                            picked ? (
                              <SymbolView
                                name={{ ios: "checkmark", android: "check" }}
                                size={16}
                                weight="semibold"
                                tintColor={accent}
                                accessibilityLabel={`${m.name} ${c.name}, in stock`}
                              />
                            ) : undefined,
                          )}
                        >
                          {c.name}
                        </ListItem>
                      );
                    })
                  : null}
                <FieldGroup.SectionFooter>
                  <Text>{m.hint}</Text>
                </FieldGroup.SectionFooter>
              </FieldGroup.Section>
            );
          })}

          {matched.length > 0 ? (
            <FieldGroup.Section>
              <FieldGroup.SectionFooter>
                <Text>
                  {`You'll match requests for ${andList(
                    matched.map(
                      (x, i) =>
                        `${x.name} in ${x.count}${i === 0 ? (x.count === 1 ? " colour" : " colours") : ""}`,
                    ),
                  )}.${
                    matched.length === 1 && matched[0].count === 1
                      ? " Your setup is narrow, so you may get few requests. PLA in white or charcoal covers the most models."
                      : ""
                  }`}
                </Text>
              </FieldGroup.SectionFooter>
            </FieldGroup.Section>
          ) : null}
        </FieldGroup>
      </Host>
    </>
  );
}
