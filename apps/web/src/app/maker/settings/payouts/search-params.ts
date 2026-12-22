import type { Route } from "next";
import {
  createLoader,
  createSerializer,
  parseAsString,
  type UrlKeys,
} from "nuqs/server";

const payoutsSettingsSearchParams = {
  /** Set when going to Stripe failed. */
  payoutsError: parseAsString,
};

const urlKeys: UrlKeys<typeof payoutsSettingsSearchParams> = {
  payoutsError: "payouts_error",
};

export const loadPayoutsSettingsSearchParams = createLoader(
  payoutsSettingsSearchParams,
  { urlKeys },
);

export const serializePayoutsSettings = createSerializer<
  typeof payoutsSettingsSearchParams,
  Route,
  Route
>(payoutsSettingsSearchParams, { urlKeys });
