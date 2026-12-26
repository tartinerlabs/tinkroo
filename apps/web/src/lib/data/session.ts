/**
 * Who is signed in. The data layer reads it from the request headers, so reads
 * of an account's data are per request: pages wrap them in <Suspense>. Fixed
 * lists are static, and getOrderOptions is cached for everyone.
 */

import "server-only";
import { serializeLogin } from "@web/app/(auth)/login/search-params";
import { auth } from "@web/lib/auth";
import { io } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

/**
 * Reads the login. Only a browser's POST may renew it (once a day): it sends an
 * Origin and keeps the new cookie. The app can't keep a cookie from the API and
 * a page can't set one, so renewing there would use up the day's renewal and
 * log an active person out after 7 days. The app renews with its own check.
 */
export const readSession = (requestHeaders: Headers) =>
  auth.api.getSession({
    headers: requestHeaders,
    query: { disableRefresh: !requestHeaders.has("origin") },
  });

const currentSession = cache(async () => {
  const requestHeaders = await headers();
  // Better Auth reads the clock to check the session: do it at request time
  await io();
  return readSession(requestHeaders);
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

/**
 * The signed-in account's name, email and photo, for navigation. Null when
 * logged out: Overview, Saved and the cart open without an account.
 */
export const getCurrentUser = cache(async () => {
  const user = await sessionUser();
  if (!user) return null;
  const { id, name, email, image } = user;
  return { id, name, email, image };
});
