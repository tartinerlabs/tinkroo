import { Picker, Text } from "@expo/ui/swift-ui";
import { pickerStyle, tag } from "@expo/ui/swift-ui/modifiers";

export type ChoiceRowProps<T extends string | number> = {
  title: string;
  value: T | null;
  /** What null is called, e.g. "No limit". Left out when a choice is needed. */
  none?: string;
  choices: { value: T; label: string }[];
  onChange: (value: T | null) => void;
};

/** One choice from a few, in a menu: the row iOS's own Settings uses. */
export function ChoiceRow<T extends string | number>({
  title,
  value,
  none,
  choices,
  onChange,
}: ChoiceRowProps<T>) {
  return (
    <Picker
      label={title}
      selection={String(value ?? "")}
      onSelectionChange={(selected: string) => {
        const next = choices.find((c) => String(c.value) === selected);
        // Also called when the value is put back after a failed save.
        if ((next?.value ?? null) !== value) onChange(next?.value ?? null);
      }}
      modifiers={[pickerStyle("menu")]}
    >
      {none ? <Text modifiers={[tag("")]}>{none}</Text> : null}
      {choices.map((c) => (
        <Text key={c.value} modifiers={[tag(String(c.value))]}>
          {c.label}
        </Text>
      ))}
    </Picker>
  );
}
