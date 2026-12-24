import { FieldGroup, ListItem, Text } from "@expo/ui";
import { scrollContentBackground } from "@expo/ui/swift-ui/modifiers";
import { Host, rowView } from "@mobile/components/host";
import {
  type MakerSetup,
  SaveToolbar,
  SETUP_STEPS,
  SetupFallback,
  STEP_COPY,
  STEP_HREF,
  useMakerSetup,
} from "@mobile/components/maker-setup";
import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useThemeColor } from "heroui-native";
import { Platform, View } from "react-native";

type Printer = MakerSetup["profile"]["printers"][number];

const TECHNOLOGY_LABEL: Record<Printer["technology"], string> = {
  FDM: "Filament",
  SLA: "Resin",
  MSLA: "Resin",
  SLS: "Powder",
};

/** Printer name as customers see it; "Other" isn't a brand. */
const printerName = (p: Printer) =>
  p.brand === "Other" ? p.model : `${p.brand} ${p.model}`;

export default function PrintersStepScreen() {
  const setup = useMakerSetup();
  if (!setup.data) return <SetupFallback setup={setup} />;
  return <PrintersList setup={setup.data} />;
}

function PrintersList({ setup }: { setup: MakerSetup }) {
  const background = useThemeColor("background");
  const [accent, link, muted, success, warning] = useThemeColor([
    "accent",
    "link",
    "muted",
    "success",
    "warning",
  ]);
  const { printers } = setup.profile;
  const edit = (printerId: string) =>
    router.push({
      pathname: "/maker-setup/printer/[printerId]",
      params: { printerId },
    });

  // Done goes on to the next step still to do, as the web does.
  const done = () => {
    const next = SETUP_STEPS.find((s) => s !== "printers" && !setup.state[s]);
    if (next) router.replace(STEP_HREF[next]);
    else router.back();
  };

  return (
    <>
      <SaveToolbar
        label="Done"
        onPress={done}
        disabled={!setup.state.printers}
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
          <FieldGroup.Section>
            {printers.map((p) => {
              const name = printerName(p);
              const [w, d, h] = p.buildVolumeMm;
              const details = [
                p.nickname ? name : null,
                TECHNOLOGY_LABEL[p.technology],
                `${w} × ${d} × ${h} mm`,
                p.multiColour ? "Several colours" : null,
                p.photos?.printer ? null : "Photo needed",
              ]
                .filter(Boolean)
                .join(" · ");
              return (
                <ListItem
                  key={p.id}
                  onPress={() => edit(p.id)}
                  leading={
                    // The list has only SAVED_PHOTO, not the photo itself
                    rowView(
                      p.photos?.printer ? (
                        <View
                          accessible={false}
                          className="size-11 items-center justify-center rounded-lg bg-default"
                        >
                          <SymbolView
                            name={{
                              ios: "checkmark.circle.fill",
                              android: "check_circle",
                            }}
                            size={18}
                            tintColor={success}
                          />
                        </View>
                      ) : (
                        <View
                          accessible={false}
                          className="size-11 items-center justify-center rounded-lg bg-default"
                        >
                          <SymbolView
                            name={{ ios: "camera", android: "photo_camera" }}
                            size={18}
                            tintColor={warning}
                          />
                        </View>
                      ),
                    )
                  }
                  supportingText={details}
                  trailing={
                    Platform.OS === "ios" ? (
                      <SymbolView
                        name={{
                          ios: "chevron.right",
                          android: "chevron_right",
                        }}
                        size={13}
                        weight="semibold"
                        tintColor={muted}
                      />
                    ) : undefined
                  }
                >
                  {p.nickname || name}
                </ListItem>
              );
            })}
            <ListItem
              onPress={() => edit("new")}
              leading={rowView(
                <SymbolView
                  name={{ ios: "plus.circle.fill", android: "add_circle" }}
                  size={22}
                  tintColor={link}
                />,
              )}
            >
              <Text textStyle={{ color: link }}>Add a printer</Text>
            </ListItem>
            <FieldGroup.SectionFooter>
              <Text>{STEP_COPY.printers.active}</Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>
        </FieldGroup>
      </Host>
    </>
  );
}
