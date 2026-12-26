import { AsyncLocalStorage } from "node:async_hooks";

const signedIn = new AsyncLocalStorage<string>();

/** Runs a call as this account, also when others run at the same time. */
export const as = <T>(userId: string, call: () => Promise<T>) =>
  signedIn.run(userId, call);

/** Stands in for lib/data/session. */
export async function signedInUser() {
  const id = signedIn.getStore();
  if (!id) throw new Error("Use as(userId, ...) to say who is logged in");
  return { id, name: id, email: `${id}@example.com`, image: null };
}
