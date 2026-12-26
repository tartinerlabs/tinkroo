"use client";

import { AlertDialog, Button, toast } from "@heroui/react";
import { isRedirect } from "@web/components/is-redirect";
import { confirmCollectedAction } from "@web/lib/actions";
import { useState, useTransition } from "react";

/** After the owner hands over: the customer confirms they have every piece. */
export function ConfirmCollectedButton({ orderId }: { orderId: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  function confirm() {
    startTransition(async () => {
      try {
        const result = await confirmCollectedAction(orderId);
        setIsOpen(false);
        if (!result.ok) {
          toast.danger(result.error);
          return;
        }
        toast.success("Order collected. Enjoy your prints!");
      } catch (e) {
        if (isRedirect(e)) throw e;
        setIsOpen(false);
        toast.danger(
          "Couldn't confirm pickup. Check your connection and try again.",
        );
      }
    });
  }

  return (
    <>
      <Button fullWidth onPress={() => setIsOpen(true)}>
        I collected everything
      </Button>
      <AlertDialog.Backdrop
        isOpen={isOpen}
        onOpenChange={(open) => !isPending && setIsOpen(open)}
      >
        <AlertDialog.Container>
          <AlertDialog.Dialog className="sm:max-w-md">
            <AlertDialog.Header>
              <AlertDialog.Icon status="warning" />
              <AlertDialog.Heading>Collected every piece?</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              <p>
                Only confirm once you've checked every piece. Something wrong?
                Report a problem instead.
              </p>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button slot="close" variant="tertiary" isDisabled={isPending}>
                Not yet
              </Button>
              <Button isPending={isPending} onPress={confirm}>
                Yes, I have everything
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </>
  );
}
