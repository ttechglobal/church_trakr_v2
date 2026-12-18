'use client'

// Browser side of Web Push: subscribe this device, keep the server's copy fresh, unsubscribe.
// Delivery itself is done by the `send-notifications` Supabase Edge Function.

export function pushSupported() {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

function urlBase64ToUint8Array(b64) {
  const padded = (b64 + '='.repeat((4 - b64.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  const raw = window.atob(padded)
  return Uint8Array.from(raw, c => c.charCodeAt(0))
}

// "Turn off" removes the subscription but the browser permission stays granted, so remember
// the choice or the next app open would silently re-subscribe.
const OPTOUT_KEY = 'ct_push_optout'
export function isPushOptedOut() {
  try { return localStorage.getItem(OPTOUT_KEY) === '1' } catch { return false }
}
export function setPushOptedOut(v) {
  try { v ? localStorage.setItem(OPTOUT_KEY, '1') : localStorage.removeItem(OPTOUT_KEY) } catch {}
}

function deviceTimezone() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone } catch { return null }
}

/**
 * Make sure this device has a push subscription AND the server knows about it.
 * Safe to call repeatedly (on every app open). Returns the subscription or null.
 * Requires Notification permission to already be 'granted' and the user not to have turned reminders off.
 * Pass { force: true } when the user has just explicitly enabled them.
 */
export async function ensurePushSubscription({ force = false } = {}) {
  if (force) setPushOptedOut(false)
  if (!pushSupported() || Notification.permission !== 'granted' || isPushOptedOut()) return null
  const vapid = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
  if (!vapid) { console.warn('[push] NEXT_PUBLIC_VAPID_PUBLIC_KEY is not set'); return null }

  try {
    const reg = await navigator.serviceWorker.ready
    let sub = await reg.pushManager.getSubscription()
    if (!sub) {
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapid) })
    }
    const res = await fetch('/api/notifications/subscribe', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(sub.toJSON()),
    })
    if (!res.ok) return null
    return sub
  } catch (err) {
    console.warn('[push] subscribe failed:', err?.message)
    return null
  }
}

/** Tell the server which timezone reminders should follow (the device's). */
export async function syncTimezone() {
  const timezone = deviceTimezone()
  if (!timezone) return
  try {
    await fetch('/api/notifications/prefs', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ timezone }),
    })
  } catch {}
}

/** Remove this device from push (browser + server). */
export async function removePushSubscription() {
  setPushOptedOut(true)
  if (!pushSupported()) return
  try {
    const reg = await navigator.serviceWorker.ready
    const sub = await reg.pushManager.getSubscription()
    if (!sub) return
    await fetch('/api/notifications/subscribe', {
      method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }),
    }).catch(() => {})
    await sub.unsubscribe()
  } catch {}
}
