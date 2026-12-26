import { drizzleAdapter } from "@better-auth/drizzle-adapter/relations-v2";
import { expo } from "@better-auth/expo";
import brand from "@tinkroo/brand";
import { db } from "@web/db";
import * as schema from "@web/db/schema/auth";
import { orderPayments, orders } from "@web/db/schema/orders";
import { accountFolders, deleteAccountFiles } from "@web/lib/account-files";
import { emailAccountDeleted } from "@web/lib/email";
import { deleteStripeCustomer, hasUnsettledPayments } from "@web/lib/payments";
import type { Folder } from "@web/workflows/delete-files";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { oAuthProxy } from "better-auth/plugins";
import { eq } from "drizzle-orm";
import { revalidateTag } from "next/cache";
import { after } from "next/server";

/** Found before an account is deleted, for after. Both hooks get the same user object. */
const foldersOf = new WeakMap<object, Folder[]>();

export const auth = betterAuth({
  appName: brand.name,
  // One allowlist for every host the app runs on. BETTER_AUTH_URL holds the
  // production URL; oAuthProxy uses it so web previews and local logins go
  // through production's Google callback. Expo dev builds use it too (see
  // apps/mobile/src/lib/auth-client.ts); release builds call tinkroo.com.
  baseURL: {
    allowedHosts: [
      new URL(process.env.BETTER_AUTH_URL as string).host,
      // Vercel shortens the project name in per-deployment URLs
      // (tinkroo-<hash>-tartinerlabs.vercel.app); branch URLs keep it.
      "tinkroo-*-tartinerlabs.vercel.app",
      "tinkroo.localhost",
      // portless prefixes worktree servers with the branch name
      "*.tinkroo.localhost",
    ],
    protocol: "https",
  },
  database: drizzleAdapter(db, {
    provider: "pg",
    schema,
    usePlural: true,
  }),
  // Check sessions from a signed cookie, reading the database at most every
  // 30 minutes per device. An open chat renews its live query every minute;
  // without this each renewal queried Postgres and Neon never scaled to zero.
  // Trade-off: logging out on another device takes effect here within 30 min.
  session: {
    cookieCache: { enabled: true, maxAge: 30 * 60 },
  },
  // The app's "Delete account". Google-only logins have no password, so the
  // session must be fresh (logged in within the last day, freshAge).
  user: {
    deleteUser: {
      enabled: true,
      // Paid orders must finish first, so their payment records stay
      beforeDelete: async (user) => {
        if (await hasUnsettledPayments(user.id))
          throw new APIError("BAD_REQUEST", {
            code: "UNSETTLED_PAYMENTS",
            message:
              "You have paid orders that aren't finished yet. When they are finished, you can delete your account.",
          });
        // Customers' orders and payment records name the Maker who did them, so
        // the database refuses. Checked before anything is deleted.
        const [[job], [payment]] = await Promise.all([
          db
            .select({ id: orders.id })
            .from(orders)
            .where(eq(orders.makerUserId, user.id))
            .limit(1),
          db
            .select({ id: orderPayments.id })
            .from(orderPayments)
            .where(eq(orderPayments.makerUserId, user.id))
            .limit(1),
        ]);
        if (job || payment)
          throw new APIError("BAD_REQUEST", {
            code: "MAKER_HAS_JOBS",
            message:
              "Your customers' orders and receipts need your Maker details. Email contact@tinkroo.com and we'll close your account.",
          });
        // Both here, not after: what they need is deleted with the account
        foldersOf.set(user, await accountFolders(user.id));
        await deleteStripeCustomer(user.id);
      },
      // A deleted Maker's stock no longer counts toward the cached order options
      afterDelete: async (user) => {
        revalidateTag("order:options", { expire: 0 });
        const folders = foldersOf.get(user) ?? [];
        after(() => deleteAccountFiles(folders));
        after(() => emailAccountDeleted(user));
      },
    },
  },
  socialProviders: {
    google: {
      // Always show Google's account picker, so someone who logged out (or
      // shares a device) can pick a different Google account.
      prompt: "select_account",
      clientId: process.env.GOOGLE_CLIENT_ID as string,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
    },
  },
  // The Expo app's schemes (App Store, preview and dev builds), so its sign-in
  // can redirect back into the app. "mobile://" is the old scheme, kept for
  // builds installed before the change.
  trustedOrigins: [
    "tinkroo://",
    "tinkroo-preview://",
    "tinkroo-dev://",
    "mobile://",
    ...(process.env.NODE_ENV === "development" ? ["exp://", "exp://**"] : []),
  ],
  plugins: [
    expo(),
    oAuthProxy({
      productionURL: process.env.BETTER_AUTH_URL,
      secret: process.env.OAUTH_PROXY_SECRET,
    }),
    nextCookies(),
  ],
});
