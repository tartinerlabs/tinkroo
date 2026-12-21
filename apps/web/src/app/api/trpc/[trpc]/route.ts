import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { createContext } from "@web/trpc/init";
import { appRouter } from "@web/trpc/router";

const handler = (req: Request) =>
  fetchRequestHandler({
    endpoint: "/api/trpc",
    req,
    router: appRouter,
    createContext,
    // The app sends makers.nearby as POST, to keep the postal code out of URLs.
    allowMethodOverride: true,
    // Caps calls per batch request, so one request can't run thousands of
    // procedures. The app's batch links send at most this many (maxItems).
    maxBatchSize: 10,
  });

export { handler as GET, handler as POST };
