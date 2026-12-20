import { expoClient } from "@better-auth/expo/client";
import { createAuthClient } from "better-auth/react";
import * as SecureStore from "expo-secure-store";

export const authClient = createAuthClient({
  // The Next.js app (apps/web), which serves Better Auth at /api/auth.
  baseURL: process.env.EXPO_PUBLIC_API_URL,
  plugins: [
    // Reads the app's scheme from app.json and keeps the session in the keychain.
    expoClient({ storage: SecureStore }),
  ],
  fetchOptions: {
    // expoClient asks the server to skip oAuthProxy. Against tinkroo.localhost
    // that sends Google a localhost redirect it blocks, so dev builds let the
    // login go through tinkroo.com like local web logins do. Against
    // tinkroo.com the server skips the proxy anyway.
    onRequest: (context) => {
      if (__DEV__) context.headers.delete("x-skip-oauth-proxy");
    },
  },
});
