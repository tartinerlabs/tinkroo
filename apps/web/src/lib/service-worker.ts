/// <reference lib="webworker" />
// Shows alerts, and opens the order, job or chat when one is clicked.

declare const self: ServiceWorkerGlobalScope;

self.addEventListener("push", (event) => {
  const data = event.data?.json() ?? {};
  event.waitUntil(
    self.registration.showNotification(data.title ?? "New request", {
      body: data.body,
      icon: "/apple-icon.png",
      silent: data.silent ?? false,
      data: { url: data.url ?? "/maker/requests" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(show(event.notification.data.url));
});

/** Uses a Tinkroo tab that is already open, or opens one. */
async function show(path: string) {
  const url = new URL(path, self.location.origin).href;
  // Only tabs this worker controls: it can't move the others to another page
  const tabs = await self.clients.matchAll({ type: "window" });
  const tab =
    tabs.find((t) => t.url === url) ??
    tabs.find((t) => t.visibilityState === "visible") ??
    tabs[0];
  if (!tab) return self.clients.openWindow(url);
  // Focus first: the click only allows it for a moment
  await tab.focus();
  if (tab.url !== url) await tab.navigate(url);
}

export {};
