import { serializeLogin } from "@web/app/(auth)/login/search-params";
import { getSessionCookie } from "better-auth/cookies";
import { type NextRequest, NextResponse } from "next/server";

/**
 * Sends anyone without a session cookie to log in, then back to this page.
 * This only checks that the cookie exists; pages that read owner data still
 * check the session itself, and read the page to come back to from x-page.
 * Overview, Saved and the cart open logged out: they stay in this browser
 * until login, and choosing Makers asks for it.
 */
export async function proxy(request: NextRequest) {
  const page = `${request.nextUrl.pathname}${request.nextUrl.search}`;

  if (!getSessionCookie(request)) {
    return NextResponse.redirect(
      new URL(serializeLogin("/login", { next: page }), request.url),
    );
  }

  const headers = new Headers(request.headers);
  headers.set("x-page", page);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: [
    "/dashboard/orders/:path*",
    "/dashboard/notifications/:path*",
    "/dashboard/settings/:path*",
    "/dashboard/cart/makers",
    "/maker/:path*",
    "/api/receipts/:path*",
  ],
};
