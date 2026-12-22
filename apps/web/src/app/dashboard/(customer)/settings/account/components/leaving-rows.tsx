"use client";

import { AlertDialog, Button, Separator, toast } from "@heroui/react";
import { ItemCard } from "@heroui-pro/react";
import { authClient, logOut } from "@web/lib/auth-client";
import { useRouter } from "next/navigation";
import posthog from "posthog-js";
import { useState, useTransition } from "react";

/** The delete dialog: asking first, or why the account can't go yet. */
type Step = "ask" | "unsettled" | "makerJobs" | "logInAgain";

export function LeavingRows() {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [step, setStep] = useState<Step>("ask");
  const [isPending, startTransition] = useTransition();

  function leave() {
    startTransition(async () => {
      // Network failures throw rather than return an error.
      try {
        await logOut();
      } catch {
        toast.danger("Couldn’t log out. Check your connection and try again.");
      }
    });
  }

  function deleteAccount() {
    startTransition(async () => {
      try {
        const { error } = await authClient.deleteUser();
        if (!error) {
          posthog.reset();
          // Full page load so no state from the account stays mounted.
          window.location.href = "/";
        } else if (error.code === "UNSETTLED_PAYMENTS") {
          setStep("unsettled");
        } else if (error.code === "MAKER_HAS_JOBS") {
          setStep("makerJobs");
        } else if (error.code === "SESSION_EXPIRED") {
          // Google logins have no password, so Better Auth asks for a recent
          // login (within a day) before deleting.
          setStep("logInAgain");
        } else {
          toast.danger(
            "Couldn’t delete your account. Try again, or email help@tinkroo.com.",
          );
        }
      } catch {
        toast.danger(
          "Couldn’t delete your account. Check your connection and try again.",
        );
      }
    });
  }

  function logInAgain() {
    startTransition(async () => {
      try {
        // Ends the old login first, or it stays in the list of devices
        await authClient.signOut();
        const { error } = await authClient.signIn.social({
          provider: "google",
          callbackURL: "/dashboard/settings/account",
          errorCallbackURL: "/login",
        });
        if (error) window.location.href = "/login";
      } catch {
        toast.danger("Couldn’t connect. Check your internet and try again.");
      }
    });
  }

  return (
    <>
      <ItemCard>
        <ItemCard.Content>
          <ItemCard.Title>Log out</ItemCard.Title>
          <ItemCard.Description className="whitespace-normal">
            Your saved models, cart and orders stay in your account.
          </ItemCard.Description>
        </ItemCard.Content>
        <ItemCard.Action>
          <Button
            variant="tertiary"
            isPending={isPending && !isOpen}
            onPress={leave}
          >
            Log out
          </Button>
        </ItemCard.Action>
      </ItemCard>
      <Separator />
      <ItemCard>
        <ItemCard.Content>
          <ItemCard.Title>Delete account</ItemCard.Title>
          <ItemCard.Description className="whitespace-normal">
            Removes your account and everything in it.
          </ItemCard.Description>
        </ItemCard.Content>
        <ItemCard.Action>
          <Button
            variant="danger-soft"
            aria-label="Delete account"
            isDisabled={isPending}
            onPress={() => {
              setStep("ask");
              setIsOpen(true);
            }}
          >
            Delete
          </Button>
        </ItemCard.Action>
      </ItemCard>
      <AlertDialog.Backdrop
        isOpen={isOpen}
        onOpenChange={(open) => {
          if (!isPending) setIsOpen(open);
        }}
      >
        <AlertDialog.Container>
          <AlertDialog.Dialog className="sm:max-w-md">
            {step === "ask" ? (
              <>
                <AlertDialog.Header>
                  <AlertDialog.Heading>
                    Delete your account?
                  </AlertDialog.Heading>
                </AlertDialog.Header>
                <AlertDialog.Body className="flex flex-col gap-4">
                  <p>
                    This deletes your saved models, cart, orders, chats and
                    postal code. Open requests are cancelled. If you’re a Maker,
                    your printer setup is deleted too.
                  </p>
                  <p className="font-medium">This can’t be undone.</p>
                </AlertDialog.Body>
                <AlertDialog.Footer>
                  <Button
                    slot="close"
                    variant="tertiary"
                    isDisabled={isPending}
                  >
                    Keep account
                  </Button>
                  <Button
                    variant="danger"
                    isPending={isPending}
                    onPress={deleteAccount}
                  >
                    Delete account
                  </Button>
                </AlertDialog.Footer>
              </>
            ) : step === "unsettled" ? (
              <>
                <AlertDialog.Header>
                  <AlertDialog.Heading>
                    Finish your paid orders first
                  </AlertDialog.Heading>
                </AlertDialog.Header>
                <AlertDialog.Body>
                  <p>
                    You have paid orders or jobs that aren’t finished yet.
                    Finish or cancel them, then delete your account.
                  </p>
                </AlertDialog.Body>
                <AlertDialog.Footer>
                  <Button slot="close" variant="tertiary">
                    Close
                  </Button>
                  <Button onPress={() => router.push("/dashboard/orders")}>
                    See orders
                  </Button>
                </AlertDialog.Footer>
              </>
            ) : step === "makerJobs" ? (
              <>
                <AlertDialog.Header>
                  <AlertDialog.Heading>
                    Email us to close your account
                  </AlertDialog.Heading>
                </AlertDialog.Header>
                <AlertDialog.Body>
                  <p>
                    You’ve printed for customers, and their orders and receipts
                    need your Maker details. Email help@tinkroo.com and we’ll
                    close your account for you.
                  </p>
                </AlertDialog.Body>
                <AlertDialog.Footer>
                  <Button slot="close" variant="tertiary">
                    Close
                  </Button>
                  <Button
                    onPress={() => {
                      window.location.href = "mailto:help@tinkroo.com";
                    }}
                  >
                    Email us
                  </Button>
                </AlertDialog.Footer>
              </>
            ) : (
              <>
                <AlertDialog.Header>
                  <AlertDialog.Heading>
                    Log in again to delete
                  </AlertDialog.Heading>
                </AlertDialog.Header>
                <AlertDialog.Body>
                  <p>
                    You logged in more than a day ago. Log in again so we know
                    it’s you, then we’ll bring you back here.
                  </p>
                </AlertDialog.Body>
                <AlertDialog.Footer>
                  <Button
                    slot="close"
                    variant="tertiary"
                    isDisabled={isPending}
                  >
                    Cancel
                  </Button>
                  <Button isPending={isPending} onPress={logInAgain}>
                    Log in again
                  </Button>
                </AlertDialog.Footer>
              </>
            )}
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </>
  );
}
