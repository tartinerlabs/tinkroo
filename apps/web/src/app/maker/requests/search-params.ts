import type { Route } from "next";
import {
  createLoader,
  createSerializer,
  parseAsBoolean,
  parseAsString,
} from "nuqs/server";

export const requestsSearchParams = {
  /** The request just accepted. */
  accepted: parseAsString,
  /** The request just declined. */
  declined: parseAsString,
  /** Set when the Maker just went live. */
  live: parseAsBoolean.withDefault(false),
};

export const loadRequestsSearchParams = createLoader(requestsSearchParams);

export const serializeRequests = createSerializer<
  typeof requestsSearchParams,
  Route,
  Route
>(requestsSearchParams);
