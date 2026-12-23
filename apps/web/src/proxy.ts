import { serializeLogin } from "@web/app/(auth)/login/search-params";
import { getSessionCookie } from "better-auth/cookies";
import { type NextRequest, NextResponse } from "next/server";

/**
 * Sends anyone without a session cookie to log in, then back to this page. This only checks that the
 * cookie exists; pages that read owner data still check the session itself.
 * Overview, Saved and the cart open logged out: they stay in this browser
 * until login, and choosing Makers asks for it.
 */
export async function proxy(request: NextRequest) {
  const sessionCookie = getSessionCookie(request);

  if (!sessionCookie) {
    const { pathname, search } = request.nextUrl;
    return NextResponse.redirect(
      new URL(
        serializeLogin("/login", { next: `${pathname}${search}` }),
        request.url,
      ),
    );
  }

  return NextResponse.next();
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
