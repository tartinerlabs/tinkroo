"use client";

import { AlertDialog, Button, toast } from "@heroui/react";
import { declinePriceAction } from "@web/lib/actions";
import { useState, useTransition } from "react";

/** Turns down the Maker's price; the order goes back to choosing Makers. */
export function DeclinePriceButton({
  orderId,
  makerName,
}: {
  orderId: string;
  makerName: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const decline = () =>
    startTransition(async () => {
      const result = await declinePriceAction(orderId);
      setIsOpen(false);
      if (!result.ok) toast.danger(result.error);
    });

  return (
    <>
      <Button variant="tertiary" fullWidth onPress={() => setIsOpen(true)}>
        Decline price
      </Button>
      <AlertDialog.Backdrop isOpen={isOpen} onOpenChange={setIsOpen}>
        <AlertDialog.Container>
          <AlertDialog.Dialog className="sm:max-w-md">
            <AlertDialog.Header>
              <AlertDialog.Icon status="warning" />
              <AlertDialog.Heading>
                Decline {makerName}'s price?
              </AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              <p>
                {makerName} won't print this order. You can choose other Makers
                for it straight after.
              </p>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button slot="close" variant="tertiary" isDisabled={isPending}>
                Keep price
              </Button>
              <Button variant="danger" isPending={isPending} onPress={decline}>
                Decline price
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </>
  );
}
