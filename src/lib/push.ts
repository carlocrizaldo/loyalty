import { vapidPublicKey } from './supabase'

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = window.atob(base64)
  const output = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i)
  return output
}

function bufferToBase64(buffer: ArrayBuffer | null): string {
  if (!buffer) return ''
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i])
  return window.btoa(binary)
}

export function pushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  )
}

/** iOS only exposes push to home-screen installed PWAs. */
export function isIosNeedsInstall(): boolean {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') return false
  const ua = navigator.userAgent
  const isIos = /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && 'ontouchend' in document)
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true
  return isIos && !standalone
}

async function getRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null
  try {
    return await navigator.serviceWorker.ready
  } catch {
    return null
  }
}

export interface PushPayload {
  endpoint: string
  p256dh: string
  auth: string
}

export async function readExistingSubscription(): Promise<PushPayload | null> {
  const reg = await getRegistration()
  if (!reg) return null
  const sub = await reg.pushManager.getSubscription()
  if (!sub) return null
  return {
    endpoint: sub.endpoint,
    p256dh: bufferToBase64(sub.getKey('p256dh')),
    auth: bufferToBase64(sub.getKey('auth')),
  }
}

export async function subscribeToPush(): Promise<PushPayload> {
  if (!pushSupported()) throw new Error('PUSH_UNSUPPORTED')
  if (!vapidPublicKey) throw new Error('PUSH_NOT_CONFIGURED')
  if (Notification.permission === 'denied') throw new Error('PUSH_DENIED')

  if (Notification.permission !== 'granted') {
    const permission = await Notification.requestPermission()
    if (permission !== 'granted') throw new Error('PUSH_DENIED')
  }

  const reg = await getRegistration()
  if (!reg) throw new Error('PUSH_UNSUPPORTED')

  const existing = await reg.pushManager.getSubscription()
  const sub =
    existing ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey) as unknown as BufferSource,
    }))

  const p256dh = bufferToBase64(sub.getKey('p256dh'))
  const auth = bufferToBase64(sub.getKey('auth'))
  if (!p256dh || !auth) throw new Error('PUSH_UNSUPPORTED')
  return { endpoint: sub.endpoint, p256dh, auth }
}

export async function unsubscribeFromPush(): Promise<string | null> {
  const reg = await getRegistration()
  if (!reg) return null
  const sub = await reg.pushManager.getSubscription()
  if (!sub) return null
  const endpoint = sub.endpoint
  try {
    await sub.unsubscribe()
  } catch {
    // the server-side row is still removed by the caller
  }
  return endpoint
}
