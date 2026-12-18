/**
 * POST   /api/notifications/subscribe  — register (or refresh) this device for push.
 * DELETE /api/notifications/subscribe  — remove this device (permission revoked / opted out).
 *
 * Devices live in `push_subscriptions` (one row per endpoint). The scheduled sender is the
 * `send-notifications` Supabase Edge Function.
 */
import { NextResponse } from 'next/server'
import { withAuth }     from '@/lib/apiAuth'

export const POST = withAuth(async (request, { user, church, admin }) => {
  const sub = await request.json().catch(() => null)
  const endpoint = sub?.endpoint, p256dh = sub?.keys?.p256dh, auth = sub?.keys?.auth
  if (typeof endpoint !== 'string' || !endpoint.startsWith('https://') || endpoint.length > 2000 || !p256dh || !auth) {
    return NextResponse.json({ error: 'Invalid subscription' }, { status: 400 })
  }

  // A device belongs to whoever registered it last (shared phone, switched account).
  const { error } = await admin.from('push_subscriptions').upsert({
    church_id:    church.id,
    user_id:      user.id,
    endpoint, p256dh, auth,
    user_agent:   (request.headers.get('user-agent') ?? '').slice(0, 300),
    last_seen_at: new Date().toISOString(),
  }, { onConflict: 'endpoint' })
  if (error) throw error

  return NextResponse.json({ success: true })
})

export const DELETE = withAuth(async (request, { church, admin }) => {
  const { endpoint } = await request.json().catch(() => ({}))
  if (typeof endpoint !== 'string') return NextResponse.json({ error: 'endpoint required' }, { status: 400 })

  const { error } = await admin.from('push_subscriptions')
    .delete().eq('church_id', church.id).eq('endpoint', endpoint)
  if (error) throw error

  return NextResponse.json({ success: true })
})
