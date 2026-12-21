import "@mobile/global.css";

import { GeistMono_400Regular, useFonts } from "@expo-google-fonts/geist-mono";
import {
  CartProvider,
  OrdersProvider,
  ProfileProvider,
  SavedProvider,
} from "@mobile/data/store";
import { usePushNotifications } from "@mobile/lib/notifications";
import { makeTRPCClient, TRPCProvider } from "@mobile/lib/trpc";
import {
  focusManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { registerDevMenuItems } from "expo-dev-menu";
import { ObserveRoot, useObserve } from "expo-observe";
import {
  DarkTheme,
  DefaultTheme,
  router,
  Stack,
  ThemeProvider,
} from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { HeroUINativeProvider } from "heroui-native";
import { useEffect, useMemo, useState } from "react";
import {
  AppState,
  type AppStateStatus,
  Platform,
  useColorScheme,
} from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";

SplashScreen.preventAutoHideAsync();

// Native headers and screen backgrounds follow the system scheme, on the
// same stone neutrals as global.css.
const lightTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: "#fafaf9",
    card: "#fafaf9",
    text: "#1c1917",
    border: "#e7e5e4",
    primary: "#c2410c",
  },
};

const darkTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: "#0c0a09",
    card: "#0c0a09",
    text: "#fafaf9",
    border: "#292524",
    primary: "#fb923c",
  },
};

// Development builds get "Developer tools" in the Expo dev menu (shake the
// phone, or Cmd+D in the simulator).
if (__DEV__) {
  registerDevMenuItems([
    {
      name: "Developer tools",
      // navigate, not push: reuses the screen when it is already open.
      callback: () => router.navigate("/dev"),
      shouldCollapse: true,
    },
  ]).catch(() => {});
}

/** Needs the tRPC client, so it sits inside the providers. */
function PushNotifications() {
  usePushNotifications();
  return null;
}

function RootLayout() {
  // Text uses the system font; Geist Mono is only for order and pickup codes.
  const [fontsLoaded] = useFonts({ GeistMono_400Regular });
  const { markInteractive } = useObserve();
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // Logging in is the fix for UNAUTHORIZED, so show it straight away.
            retry: (failureCount, error) =>
              failureCount < 3 &&
              !(
                error instanceof TRPCClientError &&
                error.data?.code === "UNAUTHORIZED"
              ),
          },
        },
      }),
  );
  const [trpcClient] = useState(makeTRPCClient);
  const colorScheme = useColorScheme();
  const safeTop = useSafeAreaInsets().top;
  // Toasts sit below the header, so they never cover its buttons or title.
  // On iOS its native buttons also take touches through the toast, so an Undo
  // drawn over them would press them instead. A custom inset replaces the
  // safe area, so add it back: 44 + 8 for the iOS bar, 64 for Android's.
  const heroConfig = useMemo(
    () => ({
      toast: {
        insets: { top: safeTop + (Platform.OS === "ios" ? 52 : 64) },
      },
    }),
    [safeTop],
  );

  useEffect(() => {
    if (!fontsLoaded) return;
    SplashScreen.hideAsync();
    markInteractive();
  }, [fontsLoaded, markInteractive]);

  // Coming back to the app refetches, e.g. Saved changed on the web meanwhile.
  useEffect(() => {
    const onChange = (status: AppStateStatus) => {
      if (Platform.OS !== "web") focusManager.setFocused(status === "active");
    };
    const subscription = AppState.addEventListener("change", onChange);
    return () => subscription.remove();
  }, []);

  if (!fontsLoaded) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <QueryClientProvider client={queryClient}>
        <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
          <HeroUINativeProvider config={heroConfig}>
            <ThemeProvider
              value={colorScheme === "dark" ? darkTheme : lightTheme}
            >
              <SavedProvider>
                <ProfileProvider>
                  <CartProvider>
                    <OrdersProvider>
                      <StatusBar style="auto" />
                      <PushNotifications />
                      <Stack
                        screenOptions={{
                          headerShadowVisible: false,
                          // The tabs have no title to show, so back is a
                          // chevron only.
                          headerBackButtonDisplayMode: "minimal",
                        }}
                      >
                        <Stack.Screen
                          name="(tabs)"
                          options={{ headerShown: false }}
                        />
                        <Stack.Screen
                          name="cart"
                          // A sheet: it covers the tab bar, which only a
                          // modal should do, and checkout is a task of its own.
                          options={{
                            presentation: "modal",
                            headerShown: false,
                          }}
                        />
                        <Stack.Screen
                          name="shared"
                          options={{
                            presentation: "formSheet",
                            headerShown: false,
                            sheetAllowedDetents: "fitToContents",
                            sheetGrabberVisible: true,
                          }}
                        />
                        <Stack.Screen
                          name="model/[modelId]"
                          options={{ title: "" }}
                        />
                        <Stack.Screen
                          name="add-model"
                          options={{
                            presentation: "formSheet",
                            headerShown: false,
                            sheetAllowedDetents: "fitToContents",
                            sheetGrabberVisible: true,
                          }}
                        />
                        <Stack.Screen
                          name="rate/[orderId]"
                          options={{
                            presentation: "formSheet",
                            headerShown: false,
                            sheetAllowedDetents: "fitToContents",
                            sheetGrabberVisible: true,
                          }}
                        />
                        <Stack.Screen
                          name="browse"
                          // A page, not a sheet, so models open on top of it
                          // with a back button.
                          options={{ title: "Browse ideas" }}
                        />
                        <Stack.Screen
                          name="upload-model"
                          options={{
                            presentation: "modal",
                            title: "New model",
                          }}
                        />
                        <Stack.Screen
                          name="rename/[modelId]"
                          options={{
                            presentation: "modal",
                            title: "Rename model",
                          }}
                        />
                        <Stack.Screen
                          name="help"
                          options={{ presentation: "modal", title: "Help" }}
                        />
                        <Stack.Screen
                          name="pay/[orderId]"
                          options={{
                            presentation: "formSheet",
                            headerShown: false,
                            sheetAllowedDetents: "fitToContents",
                            sheetGrabberVisible: true,
                          }}
                        />
                        <Stack.Screen
                          name="receipt/[orderId]"
                          options={{ presentation: "modal", title: "Receipt" }}
                        />
                        <Stack.Screen
                          name="report/[orderId]"
                          options={{
                            presentation: "modal",
                            title: "Report a problem",
                          }}
                        />
                        <Stack.Screen
                          name="add-to-cart/[modelId]"
                          options={{
                            presentation: "modal",
                            title: "Add to cart",
                          }}
                        />
                        <Stack.Screen
                          name="profile"
                          options={{ presentation: "modal", title: "Account" }}
                        />
                        <Stack.Screen
                          name="notifications"
                          options={{
                            title: "Notifications",
                            // The tabs have no title of their own to go back to.
                            headerBackButtonDisplayMode: "minimal",
                          }}
                        />
                        <Stack.Screen
                          name="accept/[requestId]"
                          options={{
                            presentation: "modal",
                            title: "Accept order",
                          }}
                        />
                        <Stack.Screen
                          name="release/[jobId]"
                          options={{
                            presentation: "modal",
                            title: "Release order",
                          }}
                        />
                        <Stack.Screen
                          name="maker-setup"
                          options={{
                            presentation: "modal",
                            headerShown: false,
                          }}
                        />
                        <Stack.Screen
                          name="login"
                          options={{
                            presentation: "formSheet",
                            headerShown: false,
                            sheetAllowedDetents: "fitToContents",
                            sheetGrabberVisible: true,
                          }}
                        />
                        <Stack.Screen
                          name="paste-link"
                          options={{
                            presentation: "modal",
                            title: "Paste a link",
                          }}
                        />
                        <Stack.Screen
                          name="how-to-share"
                          options={{
                            presentation: "formSheet",
                            headerShown: false,
                            sheetAllowedDetents: "fitToContents",
                            sheetGrabberVisible: true,
                          }}
                        />
                        <Stack.Screen
                          name="incoming-share"
                          options={{ headerShown: false, animation: "none" }}
                        />
                        <Stack.Screen
                          name="dev"
                          options={{
                            presentation: "modal",
                            title: "Developer tools",
                          }}
                        />
                        <Stack.Screen
                          name="postal-code"
                          options={{
                            presentation: "modal",
                            title: "Postal code",
                          }}
                        />
                      </Stack>
                    </OrdersProvider>
                  </CartProvider>
                </ProfileProvider>
              </SavedProvider>
            </ThemeProvider>
          </HeroUINativeProvider>
        </TRPCProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}

export default ObserveRoot.wrap(RootLayout);
