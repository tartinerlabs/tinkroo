import { createLoader, createSerializer, parseAsString } from "nuqs/server";

const stopEmailsSearchParams = {
  /** The account whose emails stop. */
  user: parseAsString,
  /** Which kind of alert. */
  kind: parseAsString,
  /** Proves the link came from one of our emails. */
  signature: parseAsString,
};

export const loadStopEmailsSearchParams = createLoader(stopEmailsSearchParams);

export const serializeStopEmails = createSerializer(stopEmailsSearchParams);
