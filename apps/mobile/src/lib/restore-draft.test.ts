import { restoreDraft } from "@mobile/lib/restore-draft";
import { expect, test } from "vitest";

test.each([
  ["the unsent message comes back", "Is it ready?", "", "Is it ready?"],
  [
    "words typed since stay too",
    "Is it ready?",
    "Also, ",
    "Is it ready? Also, ",
  ],
  ["after an unsent photo, typed words stay", "", "Hello", "Hello"],
])("%s", (_, unsent, typed, draft) => {
  expect(restoreDraft(unsent, typed)).toBe(draft);
});
