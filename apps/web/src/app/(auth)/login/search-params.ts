import type { Route } from "next";
import {
  createParser,
  createSerializer,
  parseAsStringLiteral,
} from "nuqs/server";

/** A page on this site. Anything a browser would read as another site is dropped. */
const parseAsSitePath = createParser({
  parse: (value) =>
    value.startsWith("/") &&
    URL.parse(value, "https://site.invalid")?.origin === "https://site.invalid"
      ? value
      : null,
  serialize: (value: string) => value,
});

export const loginSearchParams = {
  /** "cart": logging in to choose Makers for the cart kept in this browser. */
  reason: parseAsStringLiteral(["cart"]),
  /** The page they were opening, such as an order from an email. */
  next: parseAsSitePath,
};

export const serializeLogin = createSerializer<
  typeof loginSearchParams,
  Route,
  Route
>(loginSearchParams);
