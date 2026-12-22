import {
  DropdownMenu,
  Row,
  SelectableDropdownMenuItem,
  Text,
} from "@expo/ui/jetpack-compose";
import {
  clickable,
  defaultMinSize,
  fillMaxWidth,
  weight,
} from "@expo/ui/jetpack-compose/modifiers";
import type { ChoiceRowProps } from "@mobile/components/choice-row";
import { useThemeColor } from "heroui-native";
import { useState } from "react";

/** One choice from a few, in a Material menu opened from the row. */
export function ChoiceRow<T extends string | number>({
  title,
  value,
  none,
  choices,
  onChange,
}: ChoiceRowProps<T>) {
  const muted = useThemeColor("muted");
  const [isOpen, setIsOpen] = useState(false);
  const options: { value: T | null; label: string }[] = none
    ? [{ value: null, label: none }, ...choices]
    : choices;

  return (
    <DropdownMenu expanded={isOpen} onDismissRequest={() => setIsOpen(false)}>
      <DropdownMenu.Trigger>
        <Row
          verticalAlignment="center"
          horizontalArrangement={{ spacedBy: 16 }}
          modifiers={[
            fillMaxWidth(),
            clickable(() => setIsOpen(true)),
            defaultMinSize({ minHeight: 48 }),
          ]}
        >
          <Text modifiers={[weight(1)]}>{title}</Text>
          <Text color={muted}>
            {options.find((o) => o.value === value)?.label ?? ""}
          </Text>
        </Row>
      </DropdownMenu.Trigger>
      <DropdownMenu.Items>
        {options.map((o) => (
          <SelectableDropdownMenuItem
            key={String(o.value)}
            selected={o.value === value}
            onClick={() => {
              setIsOpen(false);
              if (o.value !== value) onChange(o.value);
            }}
          >
            <SelectableDropdownMenuItem.Text>
              <Text>{o.label}</Text>
            </SelectableDropdownMenuItem.Text>
          </SelectableDropdownMenuItem>
        ))}
      </DropdownMenu.Items>
    </DropdownMenu>
  );
}
