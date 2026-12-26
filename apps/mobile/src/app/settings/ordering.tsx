import { FieldGroup, ListItem, Switch, Text } from "@expo/ui";
import { ChoiceRow } from "@mobile/components/choice-row";
import {
  Detail,
  loadingRow,
  logInRow,
  SettingsForm,
  useSave,
} from "@mobile/components/settings";
import { useProfile } from "@mobile/data/profile";
import { authClient } from "@mobile/lib/auth-client";
import { useTRPC } from "@mobile/lib/trpc";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { TRAVEL_KM } from "@web/lib/data/settings/choices";
import type { OrderingChanges } from "@web/lib/data/settings/ordering";
import { router } from "expo-router";
import { useThemeColor } from "heroui-native";

export default function OrderingSettingsScreen() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const link = useThemeColor("link");
  const session = authClient.useSession();
  const loggedIn = !!session.data?.user;
  // Kept on this phone when logged out.
  const { profile, isLoaded } = useProfile();
  const settings = useQuery({
    ...trpc.settings.ordering.get.queryOptions(),
    enabled: loggedIn,
  });
  const options = useQuery(trpc.options.queryOptions());
  const save = useSave(trpc.settings.ordering.get.queryKey());
  const { mutateAsync: send } = useMutation(
    // One at a time, so quick changes are saved in the order they were made.
    trpc.settings.ordering.update.mutationOptions({
      scope: { id: "settings.ordering" },
    }),
  );
  const data = settings.data;

  const update = (change: OrderingChanges, before: OrderingChanges) =>
    save(
      (s) => ({ ...s, ...change }),
      (s) => ({ ...s, ...before }),
      () => send(change),
    );

  return (
    <SettingsForm>
      <FieldGroup.Section title="Near you">
        <ListItem
          onPress={() => router.push("/postal-code")}
          trailing={
            <Detail
              value={
                !isLoaded
                  ? undefined
                  : profile
                    ? `${profile.postalCode} · ${profile.area}`
                    : "Add"
              }
            />
          }
        >
          Postal code
        </ListItem>
        {data ? (
          <ChoiceRow
            title="How far you'll travel"
            none="Anywhere"
            value={data.travelKm}
            choices={TRAVEL_KM.map((km) => ({
              value: km,
              label: `Up to ${km} km`,
            }))}
            onChange={async (travelKm) => {
              if (await update({ travelKm }, { travelKm: data.travelKm }))
                queryClient.invalidateQueries(trpc.makers.nearby.pathFilter());
            }}
          />
        ) : null}
        <FieldGroup.SectionFooter>
          <Text>
            {`Makers see your area, never your postal code.${data ? " Makers further away than you'll travel are hidden." : ""}`}
          </Text>
        </FieldGroup.SectionFooter>
      </FieldGroup.Section>

      {!loggedIn ? (
        session.isPending ? null : (
          <FieldGroup.Section>
            {logInRow(link)}
            <FieldGroup.SectionFooter>
              <Text>
                Log in to set how far you'll travel and your usual material and
                colour.
              </Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>
        )
      ) : !data ? (
        <FieldGroup.Section>{loadingRow(settings, link)}</FieldGroup.Section>
      ) : (
        <>
          <FieldGroup.Section title="Your usual choices">
            {options.data ? (
              <ChoiceRow
                title="Material"
                none="No preference"
                value={data.usualMaterial}
                choices={options.data.materials.map((m) => ({
                  value: m.id,
                  label: m.name,
                }))}
                onChange={(usualMaterial) =>
                  update(
                    { usualMaterial },
                    { usualMaterial: data.usualMaterial },
                  )
                }
              />
            ) : (
              loadingRow(options, link)
            )}
            {options.data ? (
              <ChoiceRow
                title="Colour"
                none="No preference"
                value={data.usualColourId}
                choices={options.data.palette.map((c) => ({
                  value: c.id,
                  label: c.name,
                }))}
                onChange={(usualColourId) =>
                  update(
                    { usualColourId },
                    { usualColourId: data.usualColourId },
                  )
                }
              />
            ) : null}
            <FieldGroup.SectionFooter>
              <Text>
                Filled in when you add a model. You can change them each time.
              </Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>

          <FieldGroup.Section title="If no Maker accepts">
            <Switch
              label="Ask other Makers for me"
              value={data.askOtherMakers}
              onValueChange={(askOtherMakers) =>
                update({ askOtherMakers }, { askOtherMakers: !askOtherMakers })
              }
            />
            <FieldGroup.SectionFooter>
              <Text>
                {data.askOtherMakers && isLoaded && !profile
                  ? "Add your postal code above, so we can find the Makers nearest you."
                  : "We send your request once to the next nearest Makers. You still pay only after one accepts."}
              </Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>
        </>
      )}
    </SettingsForm>
  );
}
