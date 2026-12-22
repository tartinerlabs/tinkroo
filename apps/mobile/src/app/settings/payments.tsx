import { FieldGroup, ListItem, Text } from "@expo/ui";
import { notSaved, saveFailed } from "@mobile/components/maker-setup";
import {
  Detail,
  loadingRow,
  logInRow,
  RowAction,
  SettingsForm,
  useSave,
} from "@mobile/components/settings";
import { authClient } from "@mobile/lib/auth-client";
import { useTRPC } from "@mobile/lib/trpc";
import { useToast } from "@mobile/lib/use-toast";
import {
  initPaymentSheet,
  initStripe,
  PaymentSheet,
  PaymentSheetError,
  presentPaymentSheet,
} from "@stripe/stripe-react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  ReceiptSummary,
  SavedCard,
} from "@web/lib/data/settings/payments";
import { formatDate, formatSgd } from "@web/lib/format";
import * as Linking from "expo-linking";
import { router } from "expo-router";
import { useThemeColor } from "heroui-native";
import { useState, useTransition } from "react";
import { Alert } from "react-native";

/** How many receipts show before "All receipts". */
const FIRST = 3;

const cardName = (card: SavedCard) => `${card.brand} ending ${card.last4}`;

const receiptStatus = ({ refund, paidAt }: ReceiptSummary) =>
  !refund
    ? `Paid ${formatDate(paidAt)}`
    : refund.state === "done"
      ? `Refunded ${formatDate(refund.at)}`
      : "Refund on its way";

/** A Stripe error in plain words. Nothing is charged when saving a card. */
function cardErrorMessage(error: {
  type?: string;
  stripeErrorCode?: string;
  declineCode?: string;
}) {
  const code = error.stripeErrorCode;
  if (code === "setup_intent_authentication_failure")
    return "Your bank couldn't confirm it's you. Try again or use another card.";
  if (error.type === "card_error" || error.declineCode) {
    if (code === "expired_card")
      return "This card has expired. Try another card.";
    if (code === "incorrect_cvc" || code === "invalid_cvc")
      return "The security code didn't match. Check it and try again.";
    if (code === "incorrect_number" || code === "invalid_number")
      return "The card number isn't right. Check it and try again.";
    return "Your bank didn't accept this card. Try another card.";
  }
  if (error.type === "api_connection_error")
    return "We lost the connection. Check your internet and try again.";
  return "Couldn't save the card. Try again in a moment.";
}

export default function PaymentsSettingsScreen() {
  const trpc = useTRPC();
  const { toast } = useToast();
  const link = useThemeColor("link");
  const loggedIn = !!authClient.useSession().data?.user;
  const cards = useQuery({
    ...trpc.settings.payments.cards.queryOptions(),
    enabled: loggedIn,
  });
  const receipts = useQuery({
    ...trpc.settings.payments.receipts.queryOptions(),
    enabled: loggedIn,
  });
  const company = useQuery({
    ...trpc.settings.payments.company.queryOptions(),
    enabled: loggedIn,
  });
  const saveCards = useSave(trpc.settings.payments.cards.queryKey());
  const queryClient = useQueryClient();
  const { mutateAsync: startAddingCard } = useMutation(
    trpc.settings.payments.startAddingCard.mutationOptions(),
  );
  const { mutateAsync: removeCard } = useMutation(
    trpc.settings.payments.removeCard.mutationOptions(),
  );
  const { mutateAsync: setCompany } = useMutation(
    trpc.settings.payments.setCompany.mutationOptions(),
  );
  const [showAll, setShowAll] = useState(false);
  const [isPending, startTransition] = useTransition();

  // Stripe's own sheet takes the card: Tinkroo never sees its number.
  const addCard = () =>
    startTransition(async () => {
      try {
        const result = await startAddingCard();
        if (!result.ok) {
          Alert.alert("Couldn't add a card", result.error);
          return;
        }
        await initStripe({
          publishableKey: result.data.publishableKey,
          urlScheme: Linking.createURL("").replace(/:\/\/.*$/, ""),
        });
        const init = await initPaymentSheet({
          setupIntentClientSecret: result.data.clientSecret,
          merchantDisplayName: "Tinkroo",
          link: { display: PaymentSheet.LinkDisplay.NEVER },
          primaryButtonLabel: "Save card",
          returnURL: Linking.createURL("stripe-redirect"),
        });
        if (init.error) {
          Alert.alert("Couldn't add a card", cardErrorMessage(init.error));
          return;
        }
        const { error } = await presentPaymentSheet();
        if (error) {
          if (error.code !== PaymentSheetError.Canceled)
            Alert.alert("Card not saved", cardErrorMessage(error));
          return;
        }
        toast.show({ label: "Card saved" });
        await cards.refetch();
      } catch (error) {
        saveFailed(error, "Couldn't add a card");
      }
    });

  const confirmRemove = (card: SavedCard) =>
    Alert.alert(
      `Remove ${cardName(card)}?`,
      "You'll need to enter it again to pay with it.",
      [
        { text: "Keep card", style: "cancel" },
        {
          text: "Remove card",
          style: "destructive",
          onPress: () => {
            const before = cards.data;
            if (!before) return;
            saveCards(
              (list) =>
                list.ok
                  ? {
                      ok: true,
                      data: list.data.filter((c) => c.id !== card.id),
                    }
                  : list,
              () => before,
              () => removeCard({ id: card.id }),
            );
          },
        },
      ],
    );

  const confirmRemoveCompany = () =>
    Alert.alert(
      "Take the company off your receipts?",
      "It comes off past receipts too.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Take off",
          onPress: () =>
            startTransition(async () => {
              try {
                const result = await setCompany(null);
                if (!result.ok) {
                  notSaved(result.error);
                  return;
                }
                queryClient.setQueryData(
                  trpc.settings.payments.company.queryKey(),
                  null,
                );
                queryClient.invalidateQueries(
                  trpc.settings.payments.receipt.pathFilter(),
                );
              } catch (error) {
                saveFailed(error);
              }
            }),
        },
      ],
    );

  if (!loggedIn) {
    return (
      <SettingsForm>
        <FieldGroup.Section>{logInRow(link)}</FieldGroup.Section>
      </SettingsForm>
    );
  }

  return (
    <SettingsForm>
      <FieldGroup.Section title="Saved cards">
        {!cards.data ? (
          loadingRow(cards, link)
        ) : !cards.data.ok ? (
          <ListItem
            supportingText={cards.data.error}
            onPress={cards.isFetching ? undefined : () => cards.refetch()}
          >
            <Text textStyle={{ color: link }}>Try again</Text>
          </ListItem>
        ) : cards.data.data.length === 0 ? (
          <ListItem supportingText="Save one to pay faster next time.">
            No saved cards
          </ListItem>
        ) : (
          cards.data.data.map((card) => (
            <ListItem
              key={card.id}
              supportingText={`${card.isExpired ? "Expired" : "Expires"} ${card.expires}`}
              trailing={<RowAction label="Remove" />}
              onPress={() => confirmRemove(card)}
            >
              {cardName(card)}
            </ListItem>
          ))
        )}
        {cards.data?.ok ? (
          <ListItem onPress={isPending ? undefined : addCard}>
            <Text textStyle={{ color: link }}>Add a card</Text>
          </ListItem>
        ) : null}
        <FieldGroup.SectionFooter>
          <Text>
            Cards are kept by Stripe, not Tinkroo. You're charged only when you
            pay for an accepted order.
          </Text>
        </FieldGroup.SectionFooter>
      </FieldGroup.Section>

      <FieldGroup.Section title="Receipts">
        {!receipts.data ? (
          loadingRow(receipts, link)
        ) : receipts.data.length === 0 ? (
          <ListItem supportingText="Each order you pay for gets one here.">
            No receipts yet
          </ListItem>
        ) : (
          (showAll ? receipts.data : receipts.data.slice(0, FIRST)).map(
            (receipt) => (
              <ListItem
                key={receipt.id}
                supportingText={receiptStatus(receipt)}
                trailing={<Detail value={formatSgd(receipt.totalCents)} />}
                onPress={() =>
                  router.push({
                    pathname: "/receipt/[orderId]",
                    params: { orderId: receipt.id },
                  })
                }
              >
                {receipt.title}
              </ListItem>
            ),
          )
        )}
        {receipts.data && receipts.data.length > FIRST ? (
          <ListItem onPress={() => setShowAll(!showAll)}>
            <Text textStyle={{ color: link }}>
              {showAll
                ? "Show fewer"
                : `All receipts (${receipts.data.length})`}
            </Text>
          </ListItem>
        ) : null}
      </FieldGroup.Section>

      <FieldGroup.Section title="Business details">
        {company.data === undefined ? (
          loadingRow(company, link)
        ) : (
          <ListItem
            supportingText={
              company.data
                ? `${company.data.name}, ${company.data.uen}`
                : "For expense claims."
            }
            trailing={<Detail />}
            onPress={() => router.push("/settings/company")}
          >
            {company.data
              ? "Company on receipts"
              : "Add a company to my receipts"}
          </ListItem>
        )}
        {company.data ? (
          <ListItem onPress={isPending ? undefined : confirmRemoveCompany}>
            <Text textStyle={{ color: link }}>Take off my receipts</Text>
          </ListItem>
        ) : null}
      </FieldGroup.Section>
    </SettingsForm>
  );
}
