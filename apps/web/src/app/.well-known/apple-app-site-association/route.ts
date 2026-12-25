/**
 * Tells iPhones which pages open in the app. Keep the paths in step with
 * WEB_LINKS in apps/mobile/src/app/+native-intent.ts: a page listed here but
 * not there opens the app on a "not found" screen. Login, payouts and
 * unsubscribe pages must stay in the browser.
 *
 * The app ID starts with the Apple team's ID, so it changes if the app moves
 * to another Apple account.
 */
export function GET() {
  return Response.json({
    applinks: {
      details: [
        {
          appIDs: ["96NH8UVPYB.com.tinkroo.mobile"],
          components: [
            { "/": "/dashboard/orders/?*" },
            { "/": "/maker/jobs/?*" },
            { "/": "/maker/requests/?*" },
          ],
        },
      ],
    },
  });
}
