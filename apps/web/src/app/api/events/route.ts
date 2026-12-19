import { auth } from "@web/lib/auth";
import { Client } from "pg";

/**
 * Server-Sent Events: sends `data: changed` to a logged-in user's open screens
 * (web and app) whenever something they see changes, so they fetch again.
 * Database triggers NOTIFY on the "changes" channel with the user's id on every
 * committed change (see the live_changes migration).
 */

/** Ends each stream before the platform's time limit; clients reconnect. */
const STREAM_MS = 280_000;
/** Keeps proxies from closing a quiet stream. */
const HEARTBEAT_MS = 25_000;

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return new Response(null, { status: 401 });
  const userId = session.user.id;

  // LISTEN needs a session of its own, which the pooled URL doesn't keep.
  const db = new Client({
    connectionString: process.env.DATABASE_URL_UNPOOLED,
  });
  await db.connect();
  await db.query("LISTEN changes");

  const encoder = new TextEncoder();
  let close = () => {};
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (text: string) => {
        if (!closed) controller.enqueue(encoder.encode(text));
      };
      let closed = false;
      const heartbeat = setInterval(() => send(": ping\n\n"), HEARTBEAT_MS);
      const timeout = setTimeout(() => close(), STREAM_MS);
      close = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        clearTimeout(timeout);
        db.end().catch(() => {});
        try {
          controller.close();
        } catch {}
      };

      db.on("notification", ({ payload }) => {
        if (payload === userId) send("data: changed\n\n");
      });
      // A dropped connection ends the stream; the client reconnects and
      // fetches again, so nothing missed stays missed.
      db.on("error", close);
      db.on("end", close);
      request.signal.addEventListener("abort", close);
      // Browsers wait this long before reconnecting.
      send("retry: 1000\n\n");
    },
    cancel() {
      close();
    },
  });

  return new Response(body, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
