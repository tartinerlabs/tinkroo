import { pixelBasedPreset, type TailwindConfig } from "react-email";

/** BRAND.md's colours. Filament orange is too light behind white text, so buttons are ink. */
export const theme = {
  presets: [pixelBasedPreset],
  theme: {
    extend: {
      colors: {
        ink: "#1C1917",
        stone: "#57534E",
        porcelain: "#FAFAF9",
        line: "#E7E5E4",
        link: "#C2410C",
      },
    },
  },
} satisfies TailwindConfig;
