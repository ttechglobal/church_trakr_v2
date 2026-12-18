'use client'

import { useState, useEffect, useCallback, useRef } from 'react'

// Reminders are scheduled and sent by Supabase (pg_cron → Edge Function → Web Push), so they work
// when the app is closed. This file only holds the per-church preferences and a couple of
// in-session helpers.

export const DEFAULT_PREFS = {
  sundayMorning:   true,   // Sun 9am  — take attendance (if not taken yet)
  sundayAfternoon: true,   // Sun 1pm  — attendance still not taken
  sundayFollowUp:  true,   // Sun 2pm  — people who missed church still need follow-up
  dailyFollowUp:   true,   // Mon–Sat 3pm — follow-ups still pending
}

// ── Preferences (stored on the church, read by the scheduled sender) ─────────
export function useNotificationPrefs() {
  const [prefs, setPrefs]   = useState(DEFAULT_PREFS)
  const [loaded, setLoaded] = useState(false)
  const latest = useRef(prefs)
  latest.current = prefs

  useEffect(() => {
    let live = true
    fetch('/api/notifications/prefs')
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (live && d?.prefs) setPrefs({ ...DEFAULT_PREFS, ...d.prefs }) })
      .catch(() => {})
      .finally(() => { if (live) setLoaded(true) })
    return () => { live = false }
  }, [])

  // Optimistic toggle; rolls back if the server rejects it. Resolves to true on success.
  const toggle = useCallback(async key => {
    const before = latest.current
    const next   = { ...before, [key]: !before[key] }
    setPrefs(next)
    try {
      const res = await fetch('/api/notifications/prefs', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefs: { [key]: next[key] } }),
      })
      if (!res.ok) throw new Error()
      return true
    } catch {
      setPrefs(before)
      return false
    }
  }, [])

  return { prefs, toggle, loaded }
}

// ── In-session helpers ───────────────────────────────────────────────────────
export function showLocalNotification(title, body, url = '/dashboard') {
  showNotification(title, body, url)
}

export function notifyAttendanceSubmitted(displayName, present, absent) {
  showNotification(
    'Attendance recorded ✅',
    `${displayName} marked ${present} present, ${absent} absent. Check follow-ups.`,
    '/absentees',
    'attendance-submitted'
  )
}

function showNotification(title, body, url = '/dashboard', tag = 'churchtrakr') {
  if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') return

  const fallback = () => {
    try {
      const n = new Notification(title, { body, icon: '/icons/icon-192.png', data: { url } })
      n.onclick = () => { window.focus(); window.location.href = url; n.close() }
    } catch {}
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.ready
      .then(reg => reg.showNotification(title, { body, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', tag, data: { url } }))
      .catch(fallback)
  } else {
    fallback()
  }
}
