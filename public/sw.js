// Only used to show timer notifications: Android browsers do not support
// `new Notification()` and require a service worker registration instead.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clients) =>
        clients[0] ? clients[0].focus() : self.clients.openWindow("/focus")
      )
  );
});
