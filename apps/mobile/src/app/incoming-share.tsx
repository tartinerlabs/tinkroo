import { useSaved } from "@mobile/data/store";
import { linkedModel, parseModelLink } from "@mobile/lib/model-link";
import { router } from "expo-router";
import { clearSharedPayloads, getSharedPayloads } from "expo-sharing";
import { useEffect, useRef } from "react";
import { View } from "react-native";

// Something was shared to this app from another app. A model link with a name in
// it is saved straight away and shows the "Saved" sheet. Anything
// else (a Thingiverse link has no name, or the link isn't recognised) opens
// Paste a link, filled in, so the customer can name or fix it.
export default function IncomingShare() {
  const saved = useSaved();
  const isHandled = useRef(false);

  useEffect(() => {
    // Wait for Saved, so a link that is already there isn't saved twice.
    if (isHandled.current || !saved.isLoaded) return;
    isHandled.current = true;

    // Shared text and links, e.g. "Check this out https://…". The raw values
    // only: useIncomingShare would load the shared page to resolve it, and
    // model links are saved without fetching anything from model sites.
    const text = getSharedPayloads()
      .map((payload) => payload.value ?? "")
      .join(" ")
      .trim();
    clearSharedPayloads();

    // Back to Saved, with the result on top of it.
    router.dismissTo("/home/saved");
    if (!text) return;

    const link = parseModelLink(text);
    if (link?.suggestedName) {
      if (!saved.has(link.id)) saved.add(linkedModel(link, link.suggestedName));
      router.push({ pathname: "/shared", params: { modelId: link.id } });
    } else {
      router.push({ pathname: "/paste-link", params: { text } });
    }
  }, [saved]);

  return <View className="flex-1 bg-background" />;
}
