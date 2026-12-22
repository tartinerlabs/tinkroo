"use client";

import { AlertDialog, Button, toast } from "@heroui/react";
import {
  blockUserAction,
  unblockUserAction,
} from "@web/app/dashboard/(customer)/settings/privacy/actions";
import { useState, useTransition } from "react";

/** In a chat's header: block the other person, after confirming, or unblock them. */
export function BlockButton({
  orderId,
  userId,
  name,
  isBlocked,
}: {
  orderId: string;
  /** The other person. */
  userId: string;
  name: string;
  isBlocked: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [error, setError] = useState<string>();
  const [isPending, startTransition] = useTransition();

  function block() {
    setError(undefined);
    startTransition(async () => {
      try {
        const result = await blockUserAction(orderId);
        if (result.ok) setIsOpen(false);
        else setError(result.error);
      } catch {
        setError("Couldn’t block. Check your connection and try again.");
      }
    });
  }

  function unblock() {
    startTransition(async () => {
      try {
        const result = await unblockUserAction(userId);
        if (!result.ok) toast.danger(result.error);
      } catch {
        toast.danger("Couldn’t unblock. Check your connection and try again.");
      }
    });
  }

  return (
    <>
      <Button
        size="sm"
        variant="tertiary"
        className="ml-auto shrink-0"
        aria-label={`${isBlocked ? "Unblock" : "Block"} ${name}`}
        isPending={isPending && !isOpen}
        onPress={() => {
          if (isBlocked) {
            unblock();
            return;
          }
          setError(undefined);
          setIsOpen(true);
        }}
      >
        {isBlocked ? "Unblock" : "Block"}
      </Button>
      <AlertDialog.Backdrop
        isOpen={isOpen}
        onOpenChange={(open) => {
          if (!isPending) setIsOpen(open);
        }}
      >
        <AlertDialog.Container>
          <AlertDialog.Dialog className="sm:max-w-md">
            <AlertDialog.Header>
              <AlertDialog.Heading>Block {name}?</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body className="flex flex-col gap-4">
              <p>
                They can’t send you requests, accept yours or message you. We
                don’t tell them. You can unblock them in Settings.
              </p>
              {error ? (
                <p role="alert" className="text-danger">
                  {error}
                </p>
              ) : null}
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button slot="close" variant="tertiary" isDisabled={isPending}>
                Cancel
              </Button>
              <Button variant="danger" isPending={isPending} onPress={block}>
                Block
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </>
  );
}
