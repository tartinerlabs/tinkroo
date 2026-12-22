import { router } from "../init";
import { accountRouter } from "./account";
import { notificationsRouter } from "./notifications";
import { orderingRouter } from "./ordering";
import { paymentsRouter } from "./payments";
import { payoutsRouter } from "./payouts";
import { privacyRouter } from "./privacy";
import { requestsRouter } from "./requests";

/** One router per section of Settings, as on the web. */
export const settingsRouter = router({
  account: accountRouter,
  notifications: notificationsRouter,
  privacy: privacyRouter,
  ordering: orderingRouter,
  payments: paymentsRouter,
  requests: requestsRouter,
  payouts: payoutsRouter,
});
