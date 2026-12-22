import {
  createLoader,
  createSerializer,
  parseAsString,
  parseAsStringLiteral,
} from "nuqs/server";

export const payoutsBackSearchParams = {
  /** An app address to go back into. */
  to: parseAsString,
  /** Where to go back to, instead of setup. */
  from: parseAsStringLiteral(["profile", "settings"]),
};

export const loadPayoutsBackSearchParams = createLoader(
  payoutsBackSearchParams,
);

export const serializePayoutsBack = createSerializer(payoutsBackSearchParams);
