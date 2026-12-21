"use client";

import { buttonVariants, Card, Skeleton } from "@heroui/react";
import { serializeLogin } from "@web/app/(auth)/login/search-params";
import Link from "next/link";
import { useCustomerStore } from "./customer-store";

/**
 * The cart, from the customer store the layout loads for every page. Saved has
 * its own row on Home.
 */
export function CartCard() {
  const { isLoaded, loggedIn, cart } = useCustomerStore();
  const pieces = cart.reduce((n, l) => n + l.qty, 0);

  return (
    <Card>
      <Card.Header>
        <Card.Title>Cart</Card.Title>
        {!isLoaded ? (
          <Skeleton className="h-4 w-32 rounded" />
        ) : (
          <Card.Description>
            {cart.length === 0
              ? "Empty"
              : `${cart.length} ${cart.length === 1 ? "model" : "models"}, ${pieces} ${pieces === 1 ? "piece" : "pieces"}`}
          </Card.Description>
        )}
      </Card.Header>
      {isLoaded && cart.length > 0 ? (
        <Card.Footer>
          {/* Sending to Makers needs an account; the cart itself doesn't. */}
          <Link
            href={
              loggedIn
                ? "/dashboard/cart/makers"
                : serializeLogin("/login", { reason: "cart" })
            }
            className={buttonVariants()}
          >
            Choose Makers
          </Link>
        </Card.Footer>
      ) : null}
    </Card>
  );
}
