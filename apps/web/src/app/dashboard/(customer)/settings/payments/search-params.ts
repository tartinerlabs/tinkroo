import type { Route } from "next";
import {
  createLoader,
  createSerializer,
  parseAsString,
  type UrlKeys,
} from "nuqs/server";

const paymentsSettingsSearchParams = {
  /** Set when opening a receipt on Stripe failed. */
  receiptError: parseAsString,
};

const urlKeys: UrlKeys<typeof paymentsSettingsSearchParams> = {
  receiptError: "receipt_error",
};

export const loadPaymentsSettingsSearchParams = createLoader(
  paymentsSettingsSearchParams,
  { urlKeys },
);

export const serializePaymentsSettings = createSerializer<
  typeof paymentsSettingsSearchParams,
  Route,
  Route
>(paymentsSettingsSearchParams, { urlKeys });
