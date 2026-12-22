/** The choices each setting offers. "No limit" is null, so it isn't listed. */

/** How far a customer will travel, in km. */
export const TRAVEL_KM = [5, 10, 20];

/** How many jobs a Maker takes on at one time. */
export const JOB_LIMITS = [2, 3, 5, 10];
/** How far away a Maker's customers can be, in km. */
export const CUSTOMER_KM = [5, 10, 20];
export const SMALLEST_ORDER_CENTS = [1000, 2000, 5000];
export const MOST_PIECES = [10, 25, 50];
export const USUAL_DAYS = [1, 2, 3, 7];
export const FIRST_MESSAGE_MAX = 500;

/** Days from today, in Singapore, that each break lasts. */
export const BREAK_DAYS = { tomorrow: 1, week: 7, fortnight: 14 };
export type BreakLength = keyof typeof BREAK_DAYS;
