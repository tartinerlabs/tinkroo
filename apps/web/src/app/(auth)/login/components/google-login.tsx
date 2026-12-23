"use client";

import { Alert, Button, Card, toast } from "@heroui/react";
import brand from "@tinkroo/brand";
import { authClient } from "@web/lib/auth-client";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { useQueryStates } from "nuqs";
import { useTransition } from "react";
import { loginSearchParams, serializeLogin } from "../search-params";
import googleG from "./google-g.png";

/** The card's title, worded for why they're logging in. */
export function LoginHeader() {
  const [{ reason }] = useQueryStates(loginSearchParams);
  return reason === "cart" ? (
    <Card.Header>
      <Card.Title>Log in to send requests</Card.Title>
      <Card.Description>
        Your saved models and cart come with you. Makers see your first name
        only after they accept.
      </Card.Description>
    </Card.Header>
  ) : (
    <DefaultLoginHeader />
  );
}

// Plain exports, not LoginHeader.Default: the server page can only reach a
// client file's exports, so a property on one is undefined there.
export function DefaultLoginHeader() {
  return (
    <Card.Header>
      <Card.Title>Log in to {brand.name}</Card.Title>
      <Card.Description>
        Get your models 3D printed by a Maker near you, or print for people
        nearby.
      </Card.Description>
    </Card.Header>
  );
}

export function GoogleLogin() {
  const [isPending, startTransition] = useTransition();
  const [{ reason, next }] = useQueryStates(loginSearchParams);

  return (
    // Google's standard light button, as in the app: white fill, full-colour
    // G, dark label and a grey outline. Its branding rules fix these colours,
    // so they stay white in dark mode too.
    <Button
      fullWidth
      variant="outline"
      className="border-[#747775] bg-white text-[#1F1F1F]"
      isPending={isPending}
      onPress={() =>
        startTransition(async () => {
          // Network failures throw rather than return an error.
          try {
            const { error } = await authClient.signIn.social({
              provider: "google",
              // Carry on to the page they were opening, or from the cart to
              // choosing Makers.
              callbackURL:
                next ??
                (reason === "cart" ? "/dashboard/cart/makers" : "/dashboard"),
              // Failed Google logins come back here with ?error=<code>.
              errorCallbackURL: serializeLogin("/login", { next }),
            });
            if (error) {
              // Server and Google messages can be technical: log them,
              // show plain words.
              console.warn("Login failed", error);
              toast.danger("Couldn't log in. Please try again.");
            }
          } catch (cause) {
            // A throw means the request didn't reach the server.
            console.warn("Login couldn't connect", cause);
            toast.danger(
              "Couldn't connect. Check your internet and try again.",
            );
          }
        })
      }
    >
      <Image src={googleG} alt="" width={20} height={20} />
      Continue with Google
    </Button>
  );
}

export function GoogleLoginFallback() {
  return (
    <Button fullWidth variant="outline" isDisabled>
      <Image src={googleG} alt="" width={20} height={20} />
      Continue with Google
    </Button>
  );
}

/** Shown when Google sent someone back to /login with ?error. */
export function LoginError() {
  if (!useSearchParams().has("error")) return null;

  return (
    <Alert status="danger">
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Title>Couldn't log in</Alert.Title>
        <Alert.Description>
          Google didn't finish logging you in. Please try again.
        </Alert.Description>
      </Alert.Content>
    </Alert>
  );
}
