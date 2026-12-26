// For notifications, and for taking what a phone's Share menu sends. It keeps no pages, so the
// site is never stale.

const SHARED = 'shared-pictures'

self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('fetch', (event) => {
  const { method, url } = event.request
  const { origin, pathname } = new URL(url)
  if (method === 'POST' && origin === self.location.origin && pathname === '/share') event.respondWith(takeShare(event.request))
})

/**
 * The phone posts what was shared (share_target in manifest.webmanifest). The picture waits in a
 * cache for the pin form (src/shared.ts); the link and title go along in the address.
 */
async function takeShare(request) {
  const id = String(Date.now())
  const query = new URLSearchParams({ shared: id })
  try {
    const form = await request.formData()
    const words = (name) => String(form.get(name) || '').trim()
    // Most Android apps put the link in the text, often after a few words.
    const text = words('text')
    const found = (words('url') || text).match(/https?:\/\/[^\s<>"]+/i)
    const link = found ? found[0].replace(/[.,;:!?'’”]+$/, '') : ''
    const title = words('title') || text.replace(/https?:\/\/\S+/gi, ' ').trim()
    if (link) query.set('url', link)
    if (title && !/^https?:\/\//i.test(title)) query.set('title', title.slice(0, 200))

    await caches.delete(SHARED)
    const picture = form.getAll('pictures').find((file) => typeof file !== 'string' && file.size > 0)
    if (picture) await (await caches.open(SHARED)).put(`/shared/${id}`, new Response(picture))
  } catch {
    // Open the form with whatever we have.
  }
  return Response.redirect(`/pin?${query}`, 303)
}

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = {}
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'Wedding Pin Board', {
      body: data.body || "There's news about your board.",
      tag: data.tag,
      icon: '/icon-192.png',
      data: { url: data.url || '/' },
    }),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const path = (event.notification.data && event.notification.data.url) || '/'
  const target = new URL(path, self.location.origin).href
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      // Only bring an open page forward: moving it could interrupt a half-made pin.
      const open = windows.find((client) => 'focus' in client)
      return open ? open.focus() : self.clients.openWindow(target)
    }),
  )
})
