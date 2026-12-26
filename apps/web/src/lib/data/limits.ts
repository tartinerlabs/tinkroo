/** Highest total a maker can give for one order: S$ 10,000. */
export const MAX_TOTAL_CENTS = 1_000_000;

/** Longest model name, as in the app and on the web. */
export const MODEL_NAME_MAX = 80;
export const CART_QTY_MAX = 20;
/** Models a customer can add to their cart. */
export const CART_LINES_MAX = 100;
/**
 * Models in one request. Logging in can add a full cart from the phone or
 * browser to a full one in the account, and that must still check out.
 */
export const REQUEST_LINES_MAX = 2 * CART_LINES_MAX;
export const LINE_NOTE_MAX = 300;
/** Longest chat message. */
export const CHAT_TEXT_MAX = 2000;
/** Longest reason a Maker gives for declining or releasing an order. */
export const REASON_MAX = 300;
