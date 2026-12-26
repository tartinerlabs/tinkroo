import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  addOrder,
  addPeople,
  CUSTOMER,
  MAKER,
  removeAll,
} from "../orders/test-order";
import { getOwnerProfile } from "./setup";

const signedIn = vi.hoisted(() => ({ id: "", name: "Jun Hao" }));

vi.mock("../session", () => ({ signedInUser: async () => signedIn }));

beforeEach(addPeople);
afterEach(removeAll);

test("a Maker sees how many orders they finished", async () => {
  await addOrder({ makerUserId: MAKER, status: "collected" });
  await addOrder({ makerUserId: MAKER, status: "collected" });
  await addOrder({ makerUserId: MAKER, status: "printing" });
  signedIn.id = MAKER;
  expect((await getOwnerProfile()).printsDone).toBe(2);
  // Before any Maker setup
  signedIn.id = CUSTOMER;
  expect((await getOwnerProfile()).printsDone).toBe(0);
});
