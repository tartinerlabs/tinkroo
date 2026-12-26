import { FieldGroup, ListItem, Text } from "@expo/ui";
import { Host } from "@mobile/components/host";
import { useCart } from "@mobile/data/cart";
import { savedModels } from "@mobile/data/mock";
import { useProfile } from "@mobile/data/profile";
import { useSaved } from "@mobile/data/saved";
import { authClient } from "@mobile/lib/auth-client";
import { linkedModel, parseModelLink } from "@mobile/lib/model-link";
import { removePersistedQueries } from "@mobile/lib/query-persister";
import { useToast } from "@mobile/lib/use-toast";
import { useQueryClient } from "@tanstack/react-query";
import Constants from "expo-constants";
import { type Href, Redirect, router } from "expo-router";
import * as Updates from "expo-updates";
import { useThemeColor } from "heroui-native";
import { Platform } from "react-native";

// Developer tools: only in development builds, opened from the Expo dev menu
// ("Developer tools"). Release builds send this route back to Saved.

/** One link per site, named the way a customer might name them. */
const sampleLinks = [
  [
    "https://www.printables.com/model/1908319-cute-articulated-orca",
    "Cute articulated orca",
  ],
  [
    "https://makerworld.com/en/models/3758988-spiral-hammer-fidget",
    "Spiral hammer fidget",
  ],
  ["https://www.thingiverse.com/thing:763622", "3DBenchy"],
] as const;

const screens: { label: string; href: Href }[] = [
  { label: "How to add models", href: "/how-to-share" },
  { label: "Paste a link", href: "/paste-link" },
  { label: "Postal code", href: "/postal-code" },
  { label: "Log in", href: "/login" },
  { label: "Settings", href: "/settings" },
];

export default function DevScreen() {
  if (!__DEV__) return <Redirect href="/home" />;
  return <DevTools />;
}

function DevTools() {
  const { toast } = useToast();
  const [accent, link, danger] = useThemeColor(["accent", "link", "danger"]);
  const saved = useSaved();
  const cart = useCart();
  const profile = useProfile();
  const queryClient = useQueryClient();
  const { data } = authClient.useSession();
  const email = data?.user?.email;

  const done = (label: string) => toast.show({ label });

  /** Adds models that aren't in Saved yet and says how many were new. */
  const addAll = (models: Parameters<typeof saved.add>[0][]) => {
    const added = models.filter((model) => saved.add(model)).length;
    done(added ? `Added ${added} to Saved` : "Already in Saved");
  };

  const addSampleLinks = () =>
    addAll(
      sampleLinks.flatMap(([url, name]) => {
        const parsed = parseModelLink(url);
        return parsed ? [linkedModel(parsed, name)] : [];
      }),
    );

  // Back to a new customer's first run: the empty Saved screen is the
  // onboarding. Logging out stays on the Settings screen.
  const resetEverything = () => {
    saved.clear();
    cart.clear();
    profile.clear();
    queryClient.clear();
    removePersistedQueries(queryClient).catch(() => {});
    done("Reset to first run");
  };

  const info: [string, string][] = [
    ["API", process.env.EXPO_PUBLIC_API_URL ?? "Not set"],
    [
      "App ID",
      (Platform.OS === "ios"
        ? Constants.expoConfig?.ios?.bundleIdentifier
        : Constants.expoConfig?.android?.package) ?? "Unknown",
    ],
    ["Runtime", Updates.runtimeVersion ?? "None"],
    // A dev build running JS from Metro has no update id.
    ["Update", Updates.updateId ?? "None (dev server)"],
    ["Logged in as", email ?? "Logged out"],
  ];

  return (
    <Host seedColor={accent} style={{ flex: 1 }}>
      <FieldGroup>
        <FieldGroup.Section title="Reset">
          <ListItem onPress={resetEverything}>
            <Text textStyle={{ color: danger }}>Reset to first run</Text>
          </ListItem>
          <ListItem
            onPress={() => {
              saved.clear();
              done("Saved cleared");
            }}
            supportingText={`${saved.models.length} models`}
          >
            Clear Saved
          </ListItem>
          <ListItem
            onPress={() => {
              cart.clear();
              done("Cart cleared");
            }}
            supportingText={`${cart.lines.length} lines`}
          >
            Clear cart
          </ListItem>
          <ListItem
            onPress={() => {
              profile.clear();
              done("Postal code forgotten");
            }}
            supportingText={
              profile.profile
                ? `${profile.profile.postalCode} · ${profile.profile.area}`
                : "Not set"
            }
          >
            Forget postal code
          </ListItem>
          <FieldGroup.SectionFooter>
            <Text>
              {
                "Reset to first run clears Saved, the cart, the postal code and cached orders. It doesn't log you out."
              }
            </Text>
          </FieldGroup.SectionFooter>
        </FieldGroup.Section>

        <FieldGroup.Section title="Sample data">
          <ListItem
            onPress={addSampleLinks}
            supportingText="Printables, MakerWorld and Thingiverse"
          >
            <Text textStyle={{ color: link }}>Add sample links</Text>
          </ListItem>
          <ListItem
            onPress={() => addAll(savedModels)}
            supportingText="With photos, sizes and estimates"
          >
            <Text textStyle={{ color: link }}>Add sample models</Text>
          </ListItem>
        </FieldGroup.Section>

        <FieldGroup.Section title="Open">
          {screens.map(({ label, href }) => (
            <ListItem key={label} onPress={() => router.push(href)}>
              <Text textStyle={{ color: link }}>{label}</Text>
            </ListItem>
          ))}
        </FieldGroup.Section>

        <FieldGroup.Section title="This build">
          {info.map(([label, value]) => (
            <ListItem key={label} supportingText={value}>
              {label}
            </ListItem>
          ))}
        </FieldGroup.Section>
      </FieldGroup>
    </Host>
  );
}
