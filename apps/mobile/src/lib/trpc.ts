import { authClient } from "@mobile/lib/auth-client";
import {
  createTRPCClient,
  httpBatchLink,
  routerType,
  splitLink,
} from "@trpc/client";
import { createTRPCContext } from "@trpc/tanstack-react-query";
import type { AppRouter } from "@web/trpc/router";

export const { TRPCProvider, useTRPC, useTRPCClient } = createTRPCContext({
  router: routerType<AppRouter>(),
});

const linkOptions = {
  url: `${process.env.EXPO_PUBLIC_API_URL}/api/trpc`,
  // Matches the server's maxBatchSize; larger batches are split, not rejected.
  maxItems: 10,
  // Better Auth keeps the session cookie in the keychain, not in a
  // cookie jar, so each request carries it by hand.
  async headers() {
    const cookie = await authClient.getCookie();
    return cookie ? { Cookie: cookie } : {};
  },
  // "include" can interfere with the Cookie header set above.
  fetch: (url: RequestInfo | URL, options?: RequestInit) =>
    fetch(url, { ...options, credentials: "omit" }),
};

export const makeTRPCClient = () =>
  createTRPCClient({
    router: routerType<AppRouter>(),
    links: [
      splitLink({
        // Its input holds the customer's postal code: as POST it stays out of
        // the URL, and so out of request logs.
        condition: (op) => op.path === "makers.nearby",
        true: httpBatchLink({ ...linkOptions, methodOverride: "POST" }),
        false: httpBatchLink(linkOptions),
      }),
    ],
  });
