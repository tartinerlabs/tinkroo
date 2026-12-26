import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { createContext } from "@web/trpc/init";
import { appRouter } from "@web/trpc/router";
import { DrizzleQueryError } from "drizzle-orm";

const handler = (req: Request) =>
  fetchRequestHandler({
    endpoint: "/api/trpc",
    req,
    router: appRouter,
    createContext,
    // The app sends queries as POST, to keep postal codes out of URLs.
    allowMethodOverride: true,
    // Caps calls per batch request, so one request can't run thousands of
    // procedures. The app's batch links send at most this many (maxItems).
    maxBatchSize: 10,
    onError: ({ error, path }) => {
      // Other codes are the caller's fault, such as being logged out.
      if (error.code !== "INTERNAL_SERVER_ERROR") return;
      const cause = error.cause ?? error;
      // The database's error can list the row's own values in its details,
      // such as postal codes and messages, so log only its message and stack.
      if (cause instanceof DrizzleQueryError)
        console.error(
          "[trpc] a query failed",
          { path, query: cause.query },
          cause.cause?.stack,
        );
      // The stack alone here too: Stripe's errors carry the payment.
      else console.error("[trpc] a call failed", { path }, cause.stack);
    },
  });

export { handler as GET, handler as POST };
