import type { Route } from "next";
import { createSerializer, parseAsStringLiteral } from "nuqs/server";

export const loginSearchParams = {
  /** "cart": logging in to choose Makers for the cart kept in this browser. */
  reason: parseAsStringLiteral(["cart"]),
};

export const serializeLogin = createSerializer<
  typeof loginSearchParams,
  Route,
  Route
>(loginSearchParams);
