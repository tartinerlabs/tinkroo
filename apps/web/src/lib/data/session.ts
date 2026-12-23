import "server-only";
import { serializeLogin } from "@web/app/(auth)/login/search-params";
import { auth } from "@web/lib/auth";
import { io } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

const currentSession = cache(async () => {
  const requestHeaders = await headers();
  // Better Auth reads the clock to check the session: do it at request time
  await io();
  return auth.api.getSession({ headers: requestHeaders });
});

/** Logs in, then comes back to this page when the proxy passed on which it is. */
async function toLogin(): Promise<never> {
  const next = (await headers()).get("x-page");
  redirect(serializeLogin("/login", { next }));
}

/** The logged-in account, or null when logged out. */
export const sessionUser = async () => (await currentSession())?.user ?? null;

/**
 * The account the request is from. The tRPC maker procedures already require
 * one; on the web, a missing or expired session goes to log in.
 */
export const signedInUser = cache(async () => {
  const user = await sessionUser();
  if (!user) return toLogin();
  return user;
});

/** This login on this device. What is kept against it goes when it's logged out. */
export async function signedInSessionId() {
  const session = await currentSession();
  if (!session) return toLogin();
  return session.session.id;
}
