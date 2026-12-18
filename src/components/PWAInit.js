'use client'

import { useEffect } from 'react'
import { usePWA } from '@/hooks/usePWA'
import { ensurePushSubscription, syncTimezone } from '@/lib/push'

/**
 * Drop this into the app layout. No UI.
 * Registers the service worker (via usePWA) and, if the user has allowed notifications, keeps
 * this device's push subscription registered with the server and the church timezone current.
 * The reminders themselves are sent by Supabase — nothing is scheduled in the browser.
 */
export default function PWAInit() {
  const { swReady, permission } = usePWA()

  useEffect(() => {
    if (!swReady || permission !== 'granted') return
    ensurePushSubscription().then(sub => { if (sub) syncTimezone() })
  }, [swReady, permission])

  return null
}
