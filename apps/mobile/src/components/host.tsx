import type { ReactElement } from "react";

// Expo UI's Host. On iOS the system draws the controls and seedColor tints
// them, so this is Expo UI's own; host.android.tsx adds HeroUI's colours.
// biome-ignore lint/performance/noBarrelFile: the iOS half of a pair with host.android.tsx
export { Host } from "@expo/ui";

/** For a React Native view in a ListItem; see host.android.tsx. */
export const rowView = (view?: ReactElement) => view;
