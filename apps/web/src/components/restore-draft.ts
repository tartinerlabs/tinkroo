/** The message that didn't send, back in the box above anything typed since. */
export const restoreDraft = (unsent: string, typed: string) =>
  [unsent, typed].filter((text) => text.trim()).join("\n");
