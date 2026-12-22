"use client";

import {
  Button,
  Description,
  FieldError,
  Input,
  Label,
  Modal,
  TextField,
} from "@heroui/react";
import { ItemCard } from "@heroui-pro/react";
import {
  areaForPostalCodeAction,
  setPickupPostalCodeAction,
} from "@web/lib/actions";
import { type FormEvent, useState, useTransition } from "react";

/** The pickup postal code, changed in a dialog. */
export function PostalCodeRow({
  pickup,
}: {
  pickup: { postalCode: string; area: string } | null;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [postalCode, setPostalCode] = useState("");
  const [error, setError] = useState<string>();
  const [isPending, startTransition] = useTransition();

  const open = () => {
    setPostalCode(pickup?.postalCode ?? "");
    setError(undefined);
    setIsOpen(true);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!/^\d{6}$/.test(postalCode)) {
      setError("Enter a 6-digit Singapore postal code.");
      return;
    }
    startTransition(async () => {
      try {
        if (!(await areaForPostalCodeAction(postalCode))) {
          setError(
            "We don't have Makers around this postal code yet. Try another one nearby.",
          );
          return;
        }
        const result = await setPickupPostalCodeAction(postalCode);
        if (result.ok) setIsOpen(false);
        else setError(result.error);
      } catch {
        setError("Couldn't save. Check your connection and try again.");
      }
    });
  };

  return (
    <ItemCard>
      <ItemCard.Content>
        <ItemCard.Title>Postal code</ItemCard.Title>
        <ItemCard.Description className="whitespace-normal">
          {pickup
            ? `${pickup.postalCode} ${pickup.area}`
            : "Not saved yet. Add it to find Makers near you."}
        </ItemCard.Description>
      </ItemCard.Content>
      <ItemCard.Action>
        <Button
          variant="tertiary"
          aria-label={pickup ? "Change postal code" : "Add postal code"}
          onPress={open}
        >
          {pickup ? "Change" : "Add"}
        </Button>
      </ItemCard.Action>
      <Modal.Backdrop
        isOpen={isOpen}
        onOpenChange={(next) => {
          if (!isPending) setIsOpen(next);
        }}
      >
        <Modal.Container size="sm">
          <Modal.Dialog>
            <form className="contents" onSubmit={submit}>
              <Modal.Header>
                <Modal.Heading>Your postal code</Modal.Heading>
              </Modal.Header>
              <Modal.Body>
                <TextField
                  value={postalCode}
                  onChange={(v) => {
                    setPostalCode(v.replace(/\D/g, "").slice(0, 6));
                    setError(undefined);
                  }}
                  isInvalid={Boolean(error)}
                  isRequired
                  autoFocus
                >
                  <Label>Postal code</Label>
                  <Input
                    inputMode="numeric"
                    autoComplete="postal-code"
                    className="font-mono tabular-nums"
                  />
                  <Description>Singapore, 6 digits</Description>
                  <FieldError>{error}</FieldError>
                </TextField>
              </Modal.Body>
              <Modal.Footer>
                <Button slot="close" variant="tertiary" isDisabled={isPending}>
                  Cancel
                </Button>
                <Button type="submit" isPending={isPending}>
                  Save
                </Button>
              </Modal.Footer>
            </form>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </ItemCard>
  );
}
