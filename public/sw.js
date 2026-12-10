// Nhận thông báo nhắc chấm công và mở app khi bấm vào
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data ? e.data.json() : {} } catch { d = { body: e.data?.text() } }
  e.waitUntil(self.registration.showNotification(d.title || 'HNT Connect', {
    body: d.body || 'Đến giờ vào ca, nhớ chấm công nhé.', icon: '/icon-192.png', badge: '/icon-192.png', tag: d.tag || d.title || 'nhac-cham-cong', data: { url: d.url || '/' },
  }))
})
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) if ('focus' in c) { if (e.notification.data?.url && 'navigate' in c) c.navigate(e.notification.data.url); return c.focus() }
    return self.clients.openWindow(e.notification.data?.url || '/')
  }))
})
