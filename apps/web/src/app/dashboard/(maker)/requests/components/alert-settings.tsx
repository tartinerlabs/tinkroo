"use client";

import { Alert, Button, Link, Switch, toast } from "@heroui/react";
import { setEmailAlertsAction } from "@web/lib/actions";
import { authClient } from "@web/lib/auth-client";
import { Bell, BellOff, Mail } from "lucide-react";
import { useOptimistic, useSyncExternalStore, useTransition } from "react";

type Permission = NotificationPermission | "unsupported";

// Notification.permission has no change event: tell readers after we ask for it
const listeners = new Set<() => void>();

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

function getPermission(): Permission {
  return "Notification" in window && "serviceWorker" in navigator
    ? Notification.permission
    : "unsupported";
}

// The server can't know this browser's permission
const getServerPermission = (): Permission => "default";

/** Browser notifications on this computer: the permission, and a way to ask for it. */
export function useBrowserAlerts() {
  const permission = useSyncExternalStore(
    subscribe,
    getPermission,
    getServerPermission,
  );

  async function turnOn() {
    if (permission === "unsupported") return;
    await navigator.serviceWorker.register("/sw.js");
    await Notification.requestPermission();
    for (const listener of listeners) listener();
  }

  return [permission, turnOn] as const;
}

/** "How you'll hear about new requests": email on or off, and browser notifications here. */
export function AlertSettings({
  emailAlerts,
  footnote,
}: {
  emailAlerts: boolean;
  footnote?: string;
}) {
  const { data: session } = authClient.useSession();
  const [email, setEmail] = useOptimistic(emailAlerts);
  const [, startTransition] = useTransition();
  const [permission, turnOn] = useBrowserAlerts();

  function changeEmail(on: boolean) {
    startTransition(async () => {
      setEmail(on);
      const result = await setEmailAlertsAction(on);
      if (!result.ok) toast.danger(result.error);
    });
  }

  return (
    <section aria-labelledby="alerts-h" className="flex flex-col gap-4">
      <div>
        <h3 id="alerts-h" className="font-semibold">
          How you'll hear about new requests
        </h3>
        <p className="mt-1 text-muted text-sm">
          Requests expire after{" "}
          <span className="font-mono tabular-nums">24</span> hours, so we tell
          you as soon as one arrives. Only about requests and your jobs.
        </p>
      </div>
      <ul className="flex flex-col">
        <li className="flex items-center gap-2 border-t border-separator py-4">
          <Mail aria-hidden="true" className="size-5 shrink-0 text-muted" />
          <div className="min-w-0 flex-1">
            <div id="alerts-email" className="text-sm font-medium">
              Email
            </div>
            <div className="truncate text-sm text-muted">
              {session?.user.email ?? "Your login email"}
            </div>
          </div>
          <Switch
            aria-labelledby="alerts-email"
            isSelected={email}
            onChange={changeEmail}
          >
            <Switch.Content>
              <Switch.Control>
                <Switch.Thumb />
              </Switch.Control>
            </Switch.Content>
          </Switch>
        </li>
        <li className="flex items-center gap-2 border-t border-separator py-4">
          {permission === "granted" ? (
            <Bell aria-hidden="true" className="size-5 shrink-0 text-muted" />
          ) : (
            <BellOff
              aria-hidden="true"
              className="size-5 shrink-0 text-muted"
            />
          )}
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium">Browser notifications</div>
            <div className="text-sm text-muted">
              {permission === "granted"
                ? "On for this computer. Turn them on in each browser you use."
                : permission === "denied"
                  ? "Blocked in this browser. Allow notifications for this site in your browser's settings."
                  : permission === "unsupported"
                    ? "This browser can't show notifications."
                    : "On this computer. Turn them on in each browser you use."}
            </div>
          </div>
          {permission === "default" && (
            <Button size="sm" variant="outline" onPress={turnOn}>
              Turn on
            </Button>
          )}
        </li>
      </ul>
      {footnote && <p className="text-muted text-sm">{footnote}</p>}
    </section>
  );
}

/** The bar under "You're accepting requests": which alerts are on, or a nudge to turn browser ones on. */
export function AlertsBar({ emailAlerts }: { emailAlerts: boolean }) {
  const [permission, turnOn] = useBrowserAlerts();
  const browser = permission === "granted";
  const text =
    emailAlerts && browser
      ? "New requests reach you by email and browser notification."
      : browser
        ? "New requests reach you by browser notification."
        : emailAlerts
          ? "Email only. Turn on browser notifications so you see requests sooner."
          : "Alerts are off. Check Requests often: each one expires after 24 hours.";

  return (
    <Alert status="default">
      <Alert.Indicator>
        {emailAlerts || browser ? <Bell /> : <BellOff />}
      </Alert.Indicator>
      <Alert.Content>
        <Alert.Description>{text}</Alert.Description>
      </Alert.Content>
      <div className="flex shrink-0 items-center gap-2">
        {permission === "default" && (
          <Button size="sm" variant="outline" onPress={turnOn}>
            Turn on
          </Button>
        )}
        <Link href="/dashboard/profile#alerts" className="text-sm">
          Alert settings
        </Link>
      </div>
    </Alert>
  );
}
