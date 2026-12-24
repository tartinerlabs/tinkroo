import { FieldGroup, ListItem, Text } from "@expo/ui";
import { rowView } from "@mobile/components/host";
import { SetupFallback } from "@mobile/components/maker-setup";
import { SettingsForm, Supporting } from "@mobile/components/settings";
import { plural } from "@mobile/data/orders";
import { useTRPC } from "@mobile/lib/trpc";
import { useQuery } from "@tanstack/react-query";
import type { StatementLine } from "@web/lib/data/settings/statements";
import { formatDay, formatMonth, formatSgd } from "@web/lib/format";
import { Stack, useLocalSearchParams } from "expo-router";
import { Typography } from "heroui-native";

/** "- S$ 9.50" for money taken off. */
const signed = (cents: number) =>
  cents < 0 ? `- ${formatSgd(-cents)}` : formatSgd(Math.abs(cents));

const lineText = (line: StatementLine) =>
  [
    `${formatDay(line.at)}, ${line.orderId}`,
    line.priceCents > 0 &&
      `Your price ${formatSgd(line.priceCents)}, Tinkroo fee ${signed(-line.feeCents)}`,
    line.returnedCents > 0 && `Refunded ${signed(-line.returnedCents)}`,
  ]
    .filter(Boolean)
    .join("\n");

const amount = (cents: number, isTotal = false) =>
  rowView(
    <Typography
      color={isTotal ? undefined : "muted"}
      weight={isTotal ? "semibold" : undefined}
      style={{ fontVariant: ["tabular-nums"] }}
    >
      {signed(cents)}
    </Typography>,
  );

export default function StatementScreen() {
  const { month } = useLocalSearchParams<{ month: string }>();
  const trpc = useTRPC();
  const statements = useQuery(trpc.settings.payouts.statements.queryOptions());
  if (!statements.data)
    return (
      <SetupFallback setup={statements} title="Couldn’t load this statement" />
    );
  const statement = statements.data.find((s) => s.month === month);
  if (!statement)
    return (
      <SettingsForm>
        <FieldGroup.Section>
          <ListItem>There's no statement for this month</ListItem>
        </FieldGroup.Section>
      </SettingsForm>
    );

  return (
    <>
      <Stack.Screen options={{ title: formatMonth(month) }} />
      <SettingsForm>
        <FieldGroup.Section title="Jobs">
          {statement.lines.map((line) => (
            <ListItem
              key={`${line.orderId}-${line.at}`}
              supportingText={<Supporting>{lineText(line)}</Supporting>}
              trailing={amount(line.earnedCents)}
            >
              {line.title}
            </ListItem>
          ))}
          <FieldGroup.SectionFooter>
            <Text>Dates are the day the customer paid, or was refunded.</Text>
          </FieldGroup.SectionFooter>
        </FieldGroup.Section>
        <FieldGroup.Section title={`Total, ${plural(statement.jobs, "job")}`}>
          <ListItem trailing={amount(statement.priceCents)}>
            Your price
          </ListItem>
          <ListItem trailing={amount(-statement.feeCents)}>
            Tinkroo fee
          </ListItem>
          {statement.returnedCents > 0 ? (
            <ListItem trailing={amount(-statement.returnedCents)}>
              Refunded
            </ListItem>
          ) : null}
          <ListItem trailing={amount(statement.earnedCents, true)}>
            You earned
          </ListItem>
        </FieldGroup.Section>
      </SettingsForm>
    </>
  );
}
