import { authClient } from "@mobile/lib/auth-client";
import { createTRPCClient, httpBatchLink, routerType } from "@trpc/client";
import { createTRPCContext } from "@trpc/tanstack-react-query";
import type { AppRouter } from "@web/trpc/router";

export const { TRPCProvider, useTRPC, useTRPCClient } = createTRPCContext({
  router: routerType<AppRouter>(),
});

export const makeTRPCClient = () =>
  createTRPCClient({
    router: routerType<AppRouter>(),
    links: [
      httpBatchLink({
        url: `${process.env.EXPO_PUBLIC_API_URL}/api/trpc`,
        // Some queries take the customer's postal code: as POST, inputs stay
        // out of the URL, and so out of request logs.
        methodOverride: "POST",
        // Matches the server's maxBatchSize; larger batches are split, not
        // rejected.
        maxItems: 10,
        // Better Auth keeps the session cookie in the keychain, not in a
        // cookie jar, so each request carries it by hand.
        async headers() {
          const cookie = await authClient.getCookie();
          return cookie ? { Cookie: cookie } : {};
        },
        // "include" can interfere with the Cookie header set above.
        fetch: (url, options) =>
          fetch(url, { ...options, credentials: "omit" }),
      }),
    ],
  });
