import { useMutation } from "@tanstack/react-query";
import { openBrowserAsync } from "expo-web-browser";
import { useTransition } from "react";
import { Alert } from "react-native";
import { useTRPC } from "./trpc";

/** Opens Stripe's receipt in the app's browser, by payment id or order number. */
export function useOpenReceipt() {
  const trpc = useTRPC();
  // A mutation, so each opening gets a new link: Stripe's expire
  const { mutateAsync: receiptLink } = useMutation(
    trpc.settings.payments.receiptLink.mutationOptions(),
  );
  const [isPending, startTransition] = useTransition();

  const openReceipt = (id: string) => {
    if (isPending) return;
    startTransition(async () => {
      try {
        const result = await receiptLink({ id });
        if (result.ok) await openBrowserAsync(result.data.url);
        else Alert.alert("Couldn't open the receipt", result.error);
      } catch {
        Alert.alert(
          "Couldn't open the receipt",
          "Check your connection and try again.",
        );
      }
    });
  };

  return openReceipt;
}
