import { FieldGroup, Text, TextInput, useNativeState } from "@expo/ui";
import { useFieldStyle } from "@mobile/components/field-style";
import {
  notSaved,
  SaveToolbar,
  SetupFallback,
  saveFailed,
} from "@mobile/components/maker-setup";
import { SettingsForm } from "@mobile/components/settings";
import { useTRPC } from "@mobile/lib/trpc";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReceiptCompany } from "@web/lib/data/settings/payments";
import { router } from "expo-router";
import { useThemeColor } from "heroui-native";
import { useTransition } from "react";

export default function CompanyScreen() {
  const trpc = useTRPC();
  const company = useQuery(trpc.settings.payments.company.queryOptions());
  if (company.data === undefined)
    return <SetupFallback setup={company} title="Couldn’t load your company" />;
  return <CompanyForm company={company.data} />;
}

function CompanyForm({ company }: { company: ReceiptCompany | null }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const fieldStyle = useFieldStyle();
  const [accent, fieldForeground, fieldPlaceholder] = useThemeColor([
    "accent",
    "field-foreground",
    "field-placeholder",
  ]);
  const name = useNativeState(company?.name ?? "");
  const uen = useNativeState(company?.uen ?? "");
  const [isPending, startTransition] = useTransition();
  const { mutateAsync: setCompany } = useMutation(
    trpc.settings.payments.setCompany.mutationOptions(),
  );

  const field = {
    autoCorrect: false,
    placeholderTextColor: fieldPlaceholder,
    selectionColor: accent,
    cursorColor: accent,
    style: fieldStyle,
    textStyle: { color: fieldForeground },
  } as const;

  const save = () =>
    startTransition(async () => {
      try {
        // The server checks both and says what to fix.
        const result = await setCompany({ name: name.get(), uen: uen.get() });
        if (!result.ok) {
          notSaved(result.error);
          return;
        }
        await queryClient.invalidateQueries(
          trpc.settings.payments.company.queryFilter(),
        );
        queryClient.invalidateQueries(
          trpc.settings.payments.receipt.pathFilter(),
        );
        router.back();
      } catch (error) {
        saveFailed(error);
      }
    });

  return (
    <>
      <SaveToolbar onPress={save} disabled={isPending} />
      <SettingsForm>
        <FieldGroup.Section title="Company name">
          <TextInput
            {...field}
            value={name}
            autoCapitalize="words"
            accessibilityLabel="Company name"
          />
        </FieldGroup.Section>
        <FieldGroup.Section title="Company registration number (UEN)">
          <TextInput
            {...field}
            value={uen}
            autoCapitalize="characters"
            placeholder="201912345K"
            accessibilityLabel="Company registration number (UEN)"
          />
          <FieldGroup.SectionFooter>
            <Text>Shown on all your receipts, including past ones.</Text>
          </FieldGroup.SectionFooter>
        </FieldGroup.Section>
      </SettingsForm>
    </>
  );
}
