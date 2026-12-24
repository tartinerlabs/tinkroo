import { initTRPC, TRPCError } from "@trpc/server";
import type { FetchCreateContextFnOptions } from "@trpc/server/adapters/fetch";
import { auth } from "@web/lib/auth";

/**
 * Reads the Better Auth session from the request. The web app sends its session
 * cookie as usual; the Expo app sends the same cookie in a `Cookie` header.
 */
export async function createContext({ req }: FetchCreateContextFnOptions) {
  const session = await auth.api.getSession({ headers: req.headers });
  return { session };
}

type Context = Awaited<ReturnType<typeof createContext>>;

const t = initTRPC.context<Context>().create({
  // An unexpected error's text can hold database details, so it never leaves
  // the server. The route logs it instead.
  errorFormatter: ({ shape }) =>
    shape.data.code === "INTERNAL_SERVER_ERROR"
      ? { ...shape, message: "Something went wrong. Try again." }
      : shape,
});

export const router = t.router;
export const publicProcedure = t.procedure;

/** Rejects requests without a session, and gives procedures a non-null session. */
export const protectedProcedure = t.procedure.use(async (opts) => {
  if (!opts.ctx.session) {
    throw new TRPCError({ code: "UNAUTHORIZED" });
  }
  return opts.next({ ctx: { session: opts.ctx.session } });
});
