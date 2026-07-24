self.addEventListener('push', (event) => {
  let payload = { title: 'BTC Market Evaluator', body: 'A tracked trade changed state.' };
  try {
    if (event.data) payload = { ...payload, ...event.data.json() };
  } catch {
    // ignore malformed payloads
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/icon.png',
      data: payload.url ?? '/notifications',
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data || '/notifications';
  event.waitUntil(self.clients.openWindow(url));
});
