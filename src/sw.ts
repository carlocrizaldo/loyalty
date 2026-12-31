/// <reference lib="webworker" />
import { precacheAndRoute, cleanupOutdatedCaches, matchPrecache } from 'workbox-precaching'

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>
}

// ---- caching ----------------------------------------------------------------
precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()

const SCOPE_PATH = new URL(self.registration.scope).pathname

// SPA navigations: network first (so a fresh deploy lands immediately), fall back
// to the precached shell when offline — direct navigation to any route works.
self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request)
          return response
        } catch {
          const shell = await matchPrecache('index.html')
          return (
            shell ??
            new Response('Offline', { status: 503, statusText: 'Offline', headers: { 'Content-Type': 'text/plain' } })
          )
        }
      })(),
    )
    return
  }

  // Everything else same-origin is served from the precache when present.
  if (url.pathname.startsWith(SCOPE_PATH)) {
    event.respondWith(
      (async () => {
        const cached = await matchPrecache(request)
        if (cached) return cached
        return fetch(request)
      })(),
    )
  }
})

self.addEventListener('install', () => {
  void self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

// ---- push notifications -----------------------------------------------------
interface PushPayload {
  title?: string
  body?: string
  url?: string
  tag?: string
  data?: Record<string, unknown>
}

self.addEventListener('push', (event) => {
  let payload: PushPayload = {}
  try {
    payload = event.data ? (event.data.json() as PushPayload) : {}
  } catch {
    payload = { body: event.data ? event.data.text() : '' }
  }
  const title = payload.title || 'Coffee Rewards'
  const options: NotificationOptions = {
    body: payload.body || '',
    icon: 'icons/icon-192.png',
    badge: 'icons/icon-192.png',
    tag: payload.tag || 'coffee-rewards',
    data: { url: payload.url || './', ...(payload.data ?? {}) },
  }
  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = (event.notification.data as { url?: string } | null)?.url || './'
  const url = new URL(target, self.registration.scope).href
  event.waitUntil(
    (async () => {
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      for (const client of clients) {
        if ('focus' in client) {
          await (client as WindowClient).focus()
          if ('navigate' in client) {
            try {
              await (client as WindowClient).navigate(url)
            } catch {
              // cross-origin or unsupported — fall through to openWindow
            }
          }
          return
        }
      }
      await self.clients.openWindow(url)
    })(),
  )
})
