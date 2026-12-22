"use client";

import { Alert, Button, Modal, Spinner, toast } from "@heroui/react";
import { ItemCard } from "@heroui-pro/react";
import {
  Elements,
  PaymentElement,
  useElements,
  useStripe,
} from "@stripe/react-stripe-js";
import type { Stripe, StripeError } from "@stripe/stripe-js";
import { loadStripe } from "@stripe/stripe-js/pure";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { startAddingCardAction } from "../actions";

function ErrorAlert({ error }: { error?: string }) {
  return (
    <div aria-live="polite" className="empty:hidden">
      {error ? (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{error}</Alert.Title>
          </Alert.Content>
        </Alert>
      ) : null}
    </div>
  );
}

/** A Stripe error in plain words. Nothing is charged when saving a card. */
function cardErrorMessage({ type, code }: StripeError) {
  if (code === "setup_intent_authentication_failure")
    return "Your bank couldn't confirm it's you. Try again or use another card.";
  if (type === "card_error") {
    if (code === "expired_card")
      return "This card has expired. Try another card.";
    if (code === "incorrect_cvc" || code === "invalid_cvc")
      return "The security code didn't match. Check it and try again.";
    if (code === "incorrect_number" || code === "invalid_number")
      return "The card number isn't right. Check it and try again.";
    return "Your bank didn't accept this card. Try another card.";
  }
  if (type === "validation_error") return "Check your card details above.";
  if (type === "api_connection_error")
    return "We lost the connection. Check your internet and try again.";
  return "Couldn't save the card. Try again in a moment.";
}

/** Saves a card with Stripe's own form, without paying anything. */
export function AddCardButton({ hasCards }: { hasCards: boolean }) {
  const [isOpen, setIsOpen] = useState(false);
  const [form, setForm] = useState<{
    clientSecret: string;
    stripe: Promise<Stripe | null>;
  }>();
  const [error, setError] = useState<string>();
  const [isPending, startTransition] = useTransition();
  /** Saving is under way inside the form, so the dialog can't close. */
  const [isSaving, setIsSaving] = useState(false);

  const load = () => {
    setError(undefined);
    // A card form works once, so each opening gets a new one
    setForm(undefined);
    startTransition(async () => {
      const result = await startAddingCardAction().catch(() => null);
      if (result?.ok)
        setForm({
          clientSecret: result.data.clientSecret,
          stripe: loadStripe(result.data.publishableKey),
        });
      else
        setError(
          result?.error ??
            "Couldn't open the card form. Check your connection and try again.",
        );
    });
  };

  return (
    <ItemCard>
      {hasCards ? null : (
        <ItemCard.Content>
          <ItemCard.Title>No saved cards</ItemCard.Title>
          <ItemCard.Description className="whitespace-normal">
            Save one to pay faster next time.
          </ItemCard.Description>
        </ItemCard.Content>
      )}
      <Button
        variant="tertiary"
        onPress={() => {
          setIsOpen(true);
          load();
        }}
      >
        Add a card
      </Button>
      <Modal.Backdrop
        isOpen={isOpen}
        onOpenChange={(open) => !isPending && !isSaving && setIsOpen(open)}
      >
        <Modal.Container size="sm">
          <Modal.Dialog>
            <Modal.CloseTrigger />
            <Modal.Header>
              <Modal.Heading>Add a card</Modal.Heading>
            </Modal.Header>
            <Modal.Body className="flex flex-col gap-6">
              {form ? (
                <Elements
                  stripe={form.stripe}
                  options={{ clientSecret: form.clientSecret }}
                >
                  <CardForm
                    onSavingChange={setIsSaving}
                    onSaved={() => setIsOpen(false)}
                  />
                </Elements>
              ) : (
                <>
                  {isPending ? (
                    <div className="flex justify-center py-6">
                      <Spinner aria-label="Loading card form" />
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
    </ItemCard>
  );
}

/** Stripe's card form and the Save button, inside <Elements>. */
function CardForm({
  onSavingChange,
  onSaved,
}: {
  onSavingChange: (isSaving: boolean) => void;
  onSaved: () => void;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const router = useRouter();
  const [isReady, setIsReady] = useState(false);
  const [error, setError] = useState<string>();
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    onSavingChange(isPending);
    return () => onSavingChange(false);
  }, [isPending, onSavingChange]);

  const save = () => {
    if (!stripe || !elements) return;
    setError(undefined);
    startTransition(async () => {
      // Cards that need a bank check (3D Secure) show it in a pop-up here
      const { error: failed } = await stripe.confirmSetup({
        elements,
        confirmParams: { return_url: window.location.href },
        redirect: "if_required",
      });
      if (failed) {
        setError(cardErrorMessage(failed));
        return;
      }
      onSaved();
      toast.success("Card saved");
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col gap-6">
      <PaymentElement
        options={{
          wallets: { applePay: "never", googlePay: "never", link: "never" },
        }}
        onReady={() => setIsReady(true)}
      />
      <p className="text-muted text-sm">
        Kept by Stripe. Nothing is charged now, and Tinkroo never sees your card
        details.
      </p>
      <ErrorAlert error={error} />
      <div className="flex justify-end gap-2">
        <Button slot="close" variant="tertiary" isDisabled={isPending}>
          Cancel
        </Button>
        <Button
          isDisabled={!stripe || !isReady}
          isPending={isPending}
          onPress={save}
        >
          Save card
        </Button>
      </div>
    </div>
  );
}
