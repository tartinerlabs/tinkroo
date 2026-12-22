"use client";

import { AlertDialog, Button, toast } from "@heroui/react";
import { useState, useTransition } from "react";
import { removeSavedCardAction } from "../actions";

export function RemoveCardButton({ id, name }: { id: string; name: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const remove = () =>
    startTransition(async () => {
      const result = await removeSavedCardAction(id).catch(() => null);
      setIsOpen(false);
      if (result?.ok) toast.success(`${name} removed`);
      else
        toast.danger(
          result?.error ??
            "Couldn't remove the card. Check your connection and try again.",
        );
    });

  return (
    <>
      <Button
        variant="tertiary"
        aria-label={`Remove ${name}`}
        onPress={() => setIsOpen(true)}
      >
        Remove
      </Button>
      <AlertDialog.Backdrop
        isOpen={isOpen}
        onOpenChange={(open) => !isPending && setIsOpen(open)}
      >
        <AlertDialog.Container>
          <AlertDialog.Dialog className="sm:max-w-md">
            <AlertDialog.Header>
              <AlertDialog.Icon status="danger" />
              <AlertDialog.Heading>Remove {name}?</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              <p>You'll need to enter it again to pay with it.</p>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button slot="close" variant="tertiary" isDisabled={isPending}>
                Keep card
              </Button>
              <Button variant="danger" isPending={isPending} onPress={remove}>
                Remove card
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </>
  );
}
