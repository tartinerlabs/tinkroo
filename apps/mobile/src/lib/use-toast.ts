import { useToast as useHeroToast } from "heroui-native";
import { useMemo } from "react";
import { AccessibilityInfo } from "react-native";

type ShowOptions = Parameters<
  ReturnType<typeof useHeroToast>["toast"]["show"]
>[0];

/**
 * HeroUI's useToast, with every toast also read out by VoiceOver and
 * TalkBack. HeroUI only draws the toast, so a screen reader user would never
 * hear "Saved" or a payment error.
 */
export function useToast() {
  const hero = useHeroToast();
  const toast = useMemo(
    () => ({
      ...hero.toast,
      show: (options: ShowOptions) => {
        const text =
          typeof options === "string"
            ? options
            : "label" in options
              ? [options.label, options.description, options.actionLabel]
                  .filter(Boolean)
                  .join(". ")
              : undefined;
        // Queued, so a screen change from the same tap doesn't cut it off.
        if (text) {
          AccessibilityInfo.announceForAccessibilityWithOptions(text, {
            queue: true,
          });
        }
        return hero.toast.show(options);
      },
    }),
    [hero.toast],
  );
  return { ...hero, toast };
}
