/** An action that went to another page, such as login, rejects with this. */
export const isRedirect = (error: unknown) =>
  error instanceof Error &&
  "digest" in error &&
  String(error.digest).startsWith("NEXT_REDIRECT");
