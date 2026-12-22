import {
  createLoader,
  createSerializer,
  parseAsStringLiteral,
} from "nuqs/server";

export const payoutsStartSearchParams = {
  kind: parseAsStringLiteral(["setup", "dashboard"]).withDefault("setup"),
  /** Where to come back to, instead of setup. */
  from: parseAsStringLiteral(["profile", "settings"]),
};

export const loadPayoutsStartSearchParams = createLoader(
  payoutsStartSearchParams,
);

export const serializePayoutsStart = createSerializer(payoutsStartSearchParams);
