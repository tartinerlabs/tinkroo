"use client";

import { Button, Modal, Spinner, toast } from "@heroui/react";
import {
  Elements,
  PaymentElement,
  useElements,
  useStripe,
} from "@stripe/react-stripe-js";
import type { Stripe, StripeError } from "@stripe/stripe-js";
import { loadStripe } from "@stripe/stripe-js/pure";
import { confirmPaymentAction, startPaymentAction } from "@web/lib/actions";
import { formatSgd } from "@web/lib/format";
import { useEffect, useState, useTransition } from "react";
import { ErrorAlert } from "../../../components/error-alert";

/**
 * A Stripe error in plain words. Only says "you haven't been charged" where
 * Stripe guarantees it: card errors, a failed bank check and unfinished card
 * details leave the payment unpaid. A lost connection might not.
 */
function paymentErrorMessage({ type, code }: StripeError) {
  if (code === "payment_intent_authentication_failure")
    return "Your bank couldn't confirm it's you. You haven't been charged. Try again or use another card.";
  if (type === "card_error") {
    if (code === "expired_card")
      return "Your card has expired. You haven't been charged. Try another card.";
    if (code === "incorrect_cvc" || code === "invalid_cvc")
      return "The security code on your card didn't match. You haven't been charged. Check it and try again.";
    if (code === "incorrect_number" || code === "invalid_number")
      return "The card number isn't right. You haven't been charged. Check it and try again.";
    return "Your card was declined. You haven't been charged. Try another card.";
  }
  if (type === "validation_error")
    return "Check your card details above. You haven't been charged.";
  if (type === "api_connection_error")
    return "We lost the connection. Check your internet, then reload this page to see if your payment went through.";
  return "Your payment didn't go through. Try again in a moment.";
}

/**
 * Pays the Maker's total plus the service fee with Stripe's Payment Element:
 * card, Apple Pay or Google Pay. The server sets the amount.
 */
export function PayButton({
  orderId,
  makerName,
  quoteCents,
  feeCents,
}: {
  orderId: string;
  makerName: string;
  quoteCents: number;
  feeCents: number;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [payment, setPayment] = useState<{
    clientSecret: string;
    publishableKey: string;
    stripe: Promise<Stripe | null>;
    savedCards?: { customerSessionClientSecret: string };
  }>();
  const [error, setError] = useState<string>();
  const [isPending, startTransition] = useTransition();
  /** Paying is under way inside the form, so the modal can't close. */
  const [isPaying, setIsPaying] = useState(false);
  const total = formatSgd(quoteCents + feeCents);

  const load = () => {
    setError(undefined);
    // The saved cards secret works once, so each opening gets a new form
    setPayment(undefined);
    startTransition(async () => {
      const result = await startPaymentAction(orderId);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setPayment({
        ...result.data,
        stripe: loadStripe(result.data.publishableKey),
      });
    });
  };

  const open = () => {
    setIsOpen(true);
    load();
  };

  return (
    <>
      <Button fullWidth onPress={open}>
        Pay {total}
      </Button>
      <Modal.Backdrop
        isOpen={isOpen}
        onOpenChange={(o) => !isPending && !isPaying && setIsOpen(o)}
      >
        <Modal.Container size="sm">
          <Modal.Dialog>
            <Modal.CloseTrigger />
            <Modal.Header>
              <Modal.Heading>Pay {total}</Modal.Heading>
            </Modal.Header>
            <Modal.Body className="flex flex-col gap-6">
              <dl className="grid grid-cols-2 gap-y-2 text-sm">
                <dt className="text-muted">{makerName}'s price</dt>
                <dd className="text-right tabular-nums">
                  {formatSgd(quoteCents)}
                </dd>
                <dt className="text-muted">Service fee</dt>
                <dd className="text-right tabular-nums">
                  {formatSgd(feeCents)}
                </dd>
                <dt className="font-medium">Total</dt>
                <dd className="text-right font-medium tabular-nums">{total}</dd>
              </dl>
              {payment ? (
                <Elements
                  stripe={payment.stripe}
                  options={{
                    clientSecret: payment.clientSecret,
                    customerSessionClientSecret:
                      payment.savedCards?.customerSessionClientSecret,
                  }}
                >
                  <PayForm
                    orderId={orderId}
                    makerName={makerName}
                    total={total}
                    isPractice={payment.publishableKey.startsWith("pk_test_")}
                    onPayingChange={setIsPaying}
                    onPaid={() => setIsOpen(false)}
                  />
                </Elements>
              ) : (
                <>
                  {isPending ? (
                    <div className="flex justify-center py-6">
                      <Spinner aria-label="Loading payment" />
                    </div>
                  ) : null}
                  <ErrorAlert error={error} />
                  {error && !isPending ? (
                    <div className="flex justify-end">
                      <Button onPress={load}>Try again</Button>
                    </div>
                  ) : null}
                </>
              )}
            </Modal.Body>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </>
  );
}

/** Stripe's payment form and the Pay button, inside <Elements>. */
function PayForm({
  orderId,
  makerName,
  total,
  isPractice,
  onPayingChange,
  onPaid,
}: {
  orderId: string;
  makerName: string;
  total: string;
  /** Stripe test keys: no real money moves. */
  isPractice: boolean;
  onPayingChange: (isPaying: boolean) => void;
  onPaid: () => void;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [isReady, setIsReady] = useState(false);
  const [error, setError] = useState<string>();
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    onPayingChange(isPending);
    return () => onPayingChange(false);
  }, [isPending, onPayingChange]);

  const pay = () => {
    if (!stripe || !elements) return;
    setError(undefined);
    startTransition(async () => {
      // Cards that need a bank check (3D Secure) show it in a pop-up here;
      // only methods that must leave the page redirect, back to this order
      const { error: failed } = await stripe.confirmPayment({
        elements,
        confirmParams: { return_url: window.location.href },
        redirect: "if_required",
      });
      if (failed) {
        setError(paymentErrorMessage(failed));
        return;
      }
      const result = await confirmPaymentAction(orderId).catch(() => null);
      if (!result?.ok) {
        // Stripe already took the payment, so don't suggest paying again.
        setError(
          "We couldn't check your payment. Reload this page in a moment before paying again.",
        );
        return;
      }
      onPaid();
      if (result.data.paid) toast.success(`Paid ${total}`);
      else toast(`Your payment of ${total} is going through`);
    });
  };

  return (
    <div className="flex flex-col gap-6">
      <PaymentElement onReady={() => setIsReady(true)} />
      <p className="text-sm text-muted">
        Paid securely through Stripe. Tinkroo never sees your card details.{" "}
        {makerName} starts printing once you've paid.
      </p>
      {isPractice ? (
        <p className="text-sm text-muted">
          Practice payment: no real money is taken.
        </p>
      ) : null}
      <ErrorAlert error={error} />
      <div className="flex justify-end gap-2">
        <Button slot="close" variant="tertiary" isDisabled={isPending}>
          Cancel
        </Button>
        <Button
          isDisabled={!stripe || !isReady}
          isPending={isPending}
          onPress={pay}
        >
          Pay {total}
        </Button>
      </div>
    </div>
  );
}
