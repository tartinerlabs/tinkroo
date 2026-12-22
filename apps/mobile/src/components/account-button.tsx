import { useMakerSetup } from "@mobile/components/maker-setup";
import { useCart } from "@mobile/data/store";
import { authClient } from "@mobile/lib/auth-client";
import { useMode } from "@mobile/lib/mode";
import { useTRPC } from "@mobile/lib/trpc";
import { useQuery } from "@tanstack/react-query";
import { Link, router, Stack } from "expo-router";
import { SymbolView } from "expo-symbols";
import {
  Avatar,
  Button,
  Chip,
  PressableFeedback,
  useThemeColor,
} from "heroui-native";
import type { ReactElement } from "react";
import { Platform, View } from "react-native";

const isAndroid = Platform.OS === "android";

/** "Ru Chern Chong" → "RC". */
export const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");

/**
 * Whether this account is a Maker, and the mode it is in. Until we know, or
 * when it can't load (e.g. offline), the app stays in the mode used last, so
 * a Maker keeps their tabs.
 */
export function useMakerMode() {
  const session = authClient.useSession();
  const loggedIn = !!session.data?.user;
  const setup = useMakerSetup(loggedIn);
  const state = setup.data?.state;
  const isSetUp = !!(state?.canGoLive || state?.acceptingJobs);
  // Paused and no longer fully set up (e.g. no printer left): still a Maker
  // while they have jobs to finish. Not asked for customers with no setup.
  const checksJobs = loggedIn && !!state && !isSetUp && state.doneCount > 0;
  const trpc = useTRPC();
  const counts = useQuery({
    ...trpc.maker.counts.queryOptions(),
    enabled: checksJobs,
  });
  const storedMode = useMode();

  // Undefined while we don't know.
  let known: boolean | undefined;
  if (!loggedIn) {
    // A failed session check, other than a 401, doesn't mean logged out.
    const isUnknown =
      session.isPending || (!!session.error && session.error.status !== 401);
    known = isUnknown ? undefined : false;
  } else if (state) {
    known = checksJobs ? counts.data && counts.data.activeJobs > 0 : isSetUp;
  }
  const isMaker = known ?? storedMode === "maker";
  // False while still loading; true once it loaded or failed.
  const ready = loggedIn
    ? !setup.isPending && !(checksJobs && counts.isPending)
    : !session.isPending;
  // Only a Maker can be in Maker mode, e.g. after logging out.
  return {
    loggedIn,
    isMaker,
    ready,
    mode: isMaker ? storedMode : "shopping",
  } as const;
}

/**
 * A tab's header: any screen items first, then (while shopping) the cart, the
 * notification bell and the account, on every tab of both modes. Logged out it is a native "Log in" bar
 * button; logged in, the avatar opens the account. Each item gets its own
 * glass background. In Maker mode a MAKER label sits on the left.
 * While shopping, a Maker's avatar is marked when requests are waiting.
 * Pass `showLogIn={false}` when the screen itself already asks to log in.
 */
export function AccountToolbar({
  children,
  showLogIn = true,
}: {
  children?: ReactElement;
  showLogIn?: boolean;
}) {
  const { data, isPending } = authClient.useSession();
  const link = useThemeColor("link");
  // Logged in only when the session carries a user; the client can return
  // an object without one (e.g. when the API is unreachable).
  const user = data?.user ?? null;
  const { isMaker, mode } = useMakerMode();
  const trpc = useTRPC();
  const { data: notifications } = useQuery({
    ...trpc.notifications.list.queryOptions(),
    enabled: !!user,
  });
  const unread = notifications?.filter((n) => !n.read).length ?? 0;
  const { data: counts } = useQuery({
    ...trpc.maker.counts.queryOptions(),
    enabled: isMaker && mode === "shopping",
  });
  const waiting = mode === "shopping" ? (counts?.requests ?? 0) : 0;
  const { lines } = useCart();
  const [accent, background, foreground] = useThemeColor([
    "accent",
    "background",
    "foreground",
  ]);

  // Built inline: Stack.Toolbar keeps only its own item types as children,
  // so a wrapper component around this button would be dropped.
  const bellLabel =
    unread > 0 ? `Notifications, ${unread} new` : "Notifications";
  const bell = !user ? null : isAndroid ? (
    <Stack.Toolbar.View key="notifications">
      <Button
        isIconOnly
        variant="ghost"
        accessibilityLabel={bellLabel}
        onPress={() => router.push("/notifications")}
      >
        <SymbolView
          name={{
            ios: "bell",
            android: unread > 0 ? "notifications_unread" : "notifications",
          }}
          size={24}
          tintColor={foreground}
        />
      </Button>
    </Stack.Toolbar.View>
  ) : (
    <Stack.Toolbar.Button
      key="notifications"
      icon={unread > 0 ? "bell.badge" : "bell"}
      accessibilityLabel={bellLabel}
      onPress={() => router.push("/notifications")}
    />
  );

  const cartLabel =
    lines.length > 0
      ? `Cart, ${lines.length} ${lines.length === 1 ? "item" : "items"}`
      : "Cart";
  const cart =
    mode !== "shopping" ? null : isAndroid ? (
      <Stack.Toolbar.View key="cart">
        <Button
          isIconOnly
          variant="ghost"
          accessibilityLabel={cartLabel}
          onPress={() => router.push("/cart")}
        >
          <SymbolView
            name={{ ios: "cart", android: "shopping_cart" }}
            size={24}
            tintColor={foreground}
          />
          {lines.length > 0 ? (
            <View
              className="absolute top-1 right-1 size-3 rounded-full border-2"
              style={{ backgroundColor: accent, borderColor: background }}
            />
          ) : null}
        </Button>
      </Stack.Toolbar.View>
    ) : (
      <Stack.Toolbar.Button
        key="cart"
        accessibilityLabel={cartLabel}
        onPress={() => router.push("/cart")}
      >
        <Stack.Toolbar.Icon sf="cart" />
        <Stack.Toolbar.Label>Cart</Stack.Toolbar.Label>
        {lines.length > 0 ? (
          <Stack.Toolbar.Badge>{String(lines.length)}</Stack.Toolbar.Badge>
        ) : null}
      </Stack.Toolbar.Button>
    );

  const account = user ? (
    <Stack.Toolbar.View key="account" separateBackground>
      <Link href="/settings" asChild>
        <PressableFeedback
          accessibilityRole="button"
          accessibilityLabel={
            waiting > 0
              ? `Settings, ${waiting} ${waiting === 1 ? "request" : "requests"} waiting`
              : "Settings"
          }
          // The 40pt avatar gets a 48pt touch target.
          hitSlop={4}
        >
          <Avatar size="sm" alt={user.name}>
            {user.image ? <Avatar.Image source={{ uri: user.image }} /> : null}
            <Avatar.Fallback>{initialsOf(user.name)}</Avatar.Fallback>
          </Avatar>
          {waiting > 0 ? (
            <View
              className="absolute top-0 right-0 size-3 rounded-full border-2"
              style={{ backgroundColor: accent, borderColor: background }}
            />
          ) : null}
        </PressableFeedback>
      </Link>
    </Stack.Toolbar.View>
  ) : isPending || !showLogIn ? null : isAndroid ? (
    <Stack.Toolbar.View key="log-in">
      <Button size="sm" variant="ghost" onPress={() => router.push("/login")}>
        <Button.Label style={{ color: link }}>Log in</Button.Label>
      </Button>
    </Stack.Toolbar.View>
  ) : (
    <Stack.Toolbar.Button
      key="log-in"
      separateBackground
      tintColor={link}
      onPress={() => router.push("/login")}
    >
      Log in
    </Stack.Toolbar.Button>
  );

  return (
    <>
      {mode === "maker" ? (
        <Stack.Toolbar placement="left">
          <Stack.Toolbar.View key="mode">
            <Chip size="sm" variant="primary" accessibilityLabel="Maker mode">
              <Chip.Label>MAKER</Chip.Label>
            </Chip>
          </Stack.Toolbar.View>
        </Stack.Toolbar>
      ) : null}
      <Stack.Toolbar placement="right">
        {children}
        {cart}
        {bell}
        {account}
      </Stack.Toolbar>
    </>
  );
}
