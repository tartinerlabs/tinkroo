"use client";

import { AlertDialog, Button, toast } from "@heroui/react";
import { isRedirect } from "@web/components/is-redirect";
import { cancelOrderAction } from "@web/lib/actions";
import { useState, useTransition } from "react";

/** "Cancel order…" with a confirm dialog. Only waiting orders can be cancelled. */
export function CancelOrderButton({
  orderId,
  title,
  fullWidth,
}: {
  orderId: string;
  title: string;
  fullWidth?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  function confirm() {
    startTransition(async () => {
      try {
        const result = await cancelOrderAction(orderId);
        // The page refreshes on failure too and may drop this button (e.g. the
        // order was claimed meanwhile), so report the error outside the dialog.
        setIsOpen(false);
        if (!result.ok) toast.danger(result.error);
      } catch (e) {
        if (isRedirect(e)) throw e;
        setIsOpen(false);
        toast.danger(
          "Couldn't cancel the order. Check your connection and try again.",
        );
      }
    });
  }

  return (
    <>
      <Button
        variant="danger-soft"
        fullWidth={fullWidth}
        onPress={() => setIsOpen(true)}
      >
        Cancel order…
      </Button>
      <AlertDialog.Backdrop isOpen={isOpen} onOpenChange={setIsOpen}>
        <AlertDialog.Container>
          <AlertDialog.Dialog className="sm:max-w-md">
            <AlertDialog.Header>
              <AlertDialog.Icon status="danger" />
              <AlertDialog.Heading>Cancel this order?</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              <p>
                Makers will no longer see your request for {title}. You can't
                undo this.
              </p>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button slot="close" variant="tertiary" isDisabled={isPending}>
                Keep order
              </Button>
              <Button variant="danger" isPending={isPending} onPress={confirm}>
                Cancel order
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </>
  );
}
