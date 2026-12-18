/**
 * POST /api/notifications/test — push a test notification to every device on this church.
 * Goes through the same Supabase Edge Function as the scheduled reminders, so a success here
 * proves the whole delivery path (VAPID keys, function deploy, device subscription).
 */
import { NextResponse } from 'next/server'
import { withAuth }     from '@/lib/apiAuth'

export const POST = withAuth(async (_request, { church }) => {
  const base   = process.env.NEXT_PUBLIC_SUPABASE_URL
  const secret = process.env.NOTIFY_CRON_SECRET
  if (!base || !secret) {
    return NextResponse.json({ error: 'Notifications are not fully set up on the server yet.' }, { status: 503 })
  }

  let res
  try {
    res = await fetch(`${base}/functions/v1/send-notifications`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json', 'x-cron-secret': secret },
      body:    JSON.stringify({ churchId: church.id }),
      signal:  AbortSignal.timeout(15000),
    })
  } catch {
    return NextResponse.json({ error: 'Could not reach the notification service.' }, { status: 502 })
  }
  if (!res.ok) return NextResponse.json({ error: 'The notification service rejected the request.' }, { status: 502 })

  const result = await res.json().catch(() => ({}))
  return NextResponse.json(result)
})
