import { Button, Text } from "@expo/ui";
import { controlSize, frame } from "@expo/ui/swift-ui/modifiers";
import { Host } from "@mobile/components/host";
import { useOrders } from "@mobile/data/orders-store";
import { usePaymentSheetAppearance } from "@mobile/lib/use-payment-sheet-appearance";
import { useToast } from "@mobile/lib/use-toast";
import {
  initPaymentSheet,
  initStripe,
  PaymentSheetError,
  presentPaymentSheet,
} from "@stripe/stripe-react-native";
import { isTRPCClientError } from "@trpc/client";
import * as Linking from "expo-linking";
import { router, useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import {
  CloseButton,
  ListGroup,
  Typography,
  useThemeColor,
} from "heroui-native";
import { useTransition } from "react";
import { ActivityIndicator, Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const large = Platform.OS === "ios" ? [controlSize("large")] : [];
const fullWidth = Platform.OS === "ios" ? [frame({ maxWidth: Infinity })] : [];

/**
 * A Stripe error in plain words. Only says "you haven't been charged" where
 * Stripe guarantees it: card errors and a failed bank check leave the payment
 * unpaid. A lost connection might not, so that asks them to check first.
 */
function paymentErrorMessage(error: {
  type?: string;
  stripeErrorCode?: string;
  declineCode?: string;
}) {
  const code = error.stripeErrorCode;
  if (code === "payment_intent_authentication_failure")
    return "Your bank couldn’t confirm it’s you. You haven’t been charged. Try again or use another card.";
  if (error.type === "card_error" || error.declineCode) {
    if (code === "expired_card")
      return "Your card has expired. You haven’t been charged. Try another card.";
    if (code === "incorrect_cvc" || code === "invalid_cvc")
      return "The security code on your card didn’t match. You haven’t been charged. Check it and try again.";
    if (code === "incorrect_number" || code === "invalid_number")
      return "The card number isn’t right. You haven’t been charged. Check it and try again.";
    return "Your card was declined. You haven’t been charged. Try another card.";
  }
  if (error.type === "api_connection_error")
    return "We lost the connection. Check your internet, then open this order again to see if your payment went through.";
  return "Your payment didn’t go through. Try again in a moment.";
}

const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? "" : "s"}`;

/**
 * Pays an accepted order with Stripe's PaymentSheet: the phone's wallet (Apple
 * Pay on iOS, Google Pay on Android) or a card. The server sets the amount.
 */
export default function PayScreen() {
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const {
    orders,
    isPending: ordersPending,
    error,
    refetch,
    startPayment,
    confirmPayment,
  } = useOrders();
  const insets = useSafeAreaInsets();
  const { toast } = useToast();
  const [accent, muted] = useThemeColor(["accent", "muted"]);
  const appearance = usePaymentSheetAppearance();
  const [isPending, startTransition] = useTransition();
  const order = orders.find((o) => o.id === orderId);

  if (!order && ordersPending) {
    return (
      <View
        className="items-center bg-background px-6 pt-6"
        style={{ paddingBottom: insets.bottom + 16 }}
      >
        <ActivityIndicator accessibilityLabel="Loading order" />
      </View>
    );
  }

  if (!order && error) {
    const loggedOut = error.code === "UNAUTHORIZED";
    return (
      <View
        className="gap-4 bg-background px-6 pt-6"
        style={{ paddingBottom: insets.bottom + 16 }}
      >
        <View className="gap-2">
          <Typography.Heading type="h3" accessibilityRole="header">
            {loggedOut
              ? "Log in to see this order"
              : "Couldn’t load this order"}
          </Typography.Heading>
          <Typography color="muted">
            {loggedOut
              ? "Your orders and chats with Makers are kept with your account."
              : "Check your connection and try again."}
          </Typography>
        </View>
        <Host matchContents seedColor={accent}>
          <Button
            variant="filled"
            label={loggedOut ? "Log in" : "Try again"}
            onPress={loggedOut ? () => router.push("/login") : refetch}
            modifiers={large}
          />
        </Host>
      </View>
    );
  }

  if (!order?.awaitingPayment || !order.total) {
    return (
      <View
        className="gap-2 bg-background px-6 pt-6"
        style={{ paddingBottom: insets.bottom + 16 }}
      >
        <Typography.Heading type="h3" accessibilityRole="header">
          {order?.payment ? "Already paid" : "Nothing to pay"}
        </Typography.Heading>
        <Typography color="muted">
          {order?.payment
            ? `You paid ${order.payment.total} with ${order.payment.method}.`
            : "This order isn’t waiting for payment."}
        </Typography>
      </View>
    );
  }

  const ownerFirstName = order.owner?.name.replace(/\s+\S\.$/, "") ?? "";
  const pieces = order.lines.reduce((sum, line) => sum + line.qty, 0);
  const detail = [
    plural(order.lines.length, "model"),
    plural(pieces, "piece"),
    order.readyBy ? `ready ${order.readyBy}` : undefined,
  ]
    .filter(Boolean)
    .join(", ");

  const pay = () =>
    startTransition(async () => {
      // Once the sheet says paid, a later error must not suggest paying again.
      let sheetDone = false;
      try {
        const { clientSecret, publishableKey, savedCards } = await startPayment(
          order.id,
        );
        await initStripe({
          publishableKey,
          // Apple Pay is off until the merchant ID is set up in Apple Developer.
          // merchantIdentifier: "merchant.com.tinkroo.mobile",
          urlScheme: Linking.createURL("").replace(/:\/\/.*$/, ""),
        });
        const init = await initPaymentSheet({
          paymentIntentClientSecret: clientSecret,
          ...savedCards,
          merchantDisplayName: "Tinkroo",
          appearance,
          primaryButtonLabel: `Pay ${order.total}`,
          // applePay: { merchantCountryCode: "SG" },
          googlePay: {
            merchantCountryCode: "SG",
            currencyCode: "SGD",
            testEnv: true,
          },
          returnURL: Linking.createURL("stripe-redirect"),
        });
        if (init.error) throw new Error(paymentErrorMessage(init.error));
        const sheet = await presentPaymentSheet();
        if (sheet.error) {
          if (sheet.error.code !== PaymentSheetError.Canceled)
            toast.show({ label: paymentErrorMessage(sheet.error) });
          return;
        }
        sheetDone = true;
        const paid = await confirmPayment(order.id);
        router.back();
        toast.show({
          label: paid
            ? `Paid ${order.total}`
            : `Your payment of ${order.total} is going through`,
        });
      } catch (error) {
        // The store throws the server's own message as a plain error; a tRPC
        // error is a failed connection or a technical one.
        toast.show({
          label: sheetDone
            ? "We couldn’t check your payment. Open this order again in a moment before paying again."
            : error instanceof Error && !isTRPCClientError(error)
              ? error.message
              : "We couldn’t start your payment. Check your connection and try again.",
        });
      }
    });

  return (
    <View
      className="gap-4 bg-background px-4 pt-6"
      style={{ paddingBottom: insets.bottom + 8 }}
    >
      <View className="flex-row items-center justify-between gap-2">
        <Typography.Heading type="h3" accessibilityRole="header">
          Pay {ownerFirstName}
        </Typography.Heading>
        <CloseButton accessibilityLabel="Close" onPress={() => router.back()} />
      </View>

      <ListGroup accessibilityLabel="Order total">
        <ListGroup.Item>
          <ListGroup.ItemContent>
            <ListGroup.ItemTitle className="font-mono">
              {order.code}
            </ListGroup.ItemTitle>
            <ListGroup.ItemDescription>{detail}</ListGroup.ItemDescription>
          </ListGroup.ItemContent>
          <ListGroup.ItemSuffix>
            <Typography type="h4" weight="bold" className="tabular-nums">
              {order.total}
            </Typography>
          </ListGroup.ItemSuffix>
        </ListGroup.Item>
      </ListGroup>

      <Host
        matchContents={{ vertical: true }}
        seedColor={accent}
        style={{ width: "100%" }}
      >
        <Button disabled={isPending} onPress={pay} modifiers={large}>
          <Text style={{ width: "100%" }} modifiers={fullWidth}>
            {isPending ? "Paying…" : `Pay ${order.total}`}
          </Text>
        </Button>
      </Host>

      <View className="flex-row gap-2">
        <SymbolView
          name={{ ios: "lock", android: "lock" }}
          size={16}
          tintColor={muted}
        />
        <Typography type="body-sm" color="muted" className="flex-1">
          Paid securely through Stripe with{" "}
          {Platform.OS === "ios" ? "Apple Pay" : "Google Pay"} or a card.
          Tinkroo never sees your card details. Full refund if {ownerFirstName}{" "}
          can’t finish.
        </Typography>
      </View>
    </View>
  );
}
