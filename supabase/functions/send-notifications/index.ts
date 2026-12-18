// Edge Function: send-notifications
//
// Called by pg_cron (every 15 min) and by the app's "send test" button.
//   • cron call  (body {})                      → claim_due_notifications() then push each new row
//   • test call  (body {churchId, title, ...})  → push one ad-hoc notification to that church's devices
// Auth: shared secret in the `x-cron-secret` header (verify_jwt is OFF for this function).
//
// Secrets (supabase secrets set ...): NOTIFY_CRON_SECRET, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by the platform.

import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false, autoRefreshToken: false } },
)

webpush.setVapidDetails(
  Deno.env.get('VAPID_SUBJECT') ?? 'mailto:support@churchtrakr.app',
  Deno.env.get('VAPID_PUBLIC_KEY')!,
  Deno.env.get('VAPID_PRIVATE_KEY')!,
)

type Notif = { id?: string; church_id: string; kind: string; title: string; body: string; url: string }

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

// Push one notification to every device of a church. Returns counts; prunes dead devices.
async function pushToChurch(n: Notif) {
  const { data: subs, error } = await supabase
    .from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('church_id', n.church_id)
  if (error) throw error

  const payload = JSON.stringify({ title: n.title, body: n.body, url: n.url, tag: n.kind })
  let sent = 0, failed = 0
  const dead: string[] = []

  await Promise.all((subs ?? []).map(async s => {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        payload,
        { TTL: 60 * 60 * 12, urgency: 'normal' },   // drop if undelivered after 12h — a stale reminder is noise
      )
      sent++
    } catch (err) {
      failed++
      const code = (err as { statusCode?: number }).statusCode
      if (code === 404 || code === 410) dead.push(s.id)   // unsubscribed / expired
      else console.error('push failed', code, (err as Error).message)
    }
  }))

  if (dead.length) await supabase.from('push_subscriptions').delete().in('id', dead)
  return { devices: subs?.length ?? 0, sent, failed, removed: dead.length }
}

Deno.serve(async req => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const secret = Deno.env.get('NOTIFY_CRON_SECRET') ?? ''
  const given  = req.headers.get('x-cron-secret') ?? ''
  if (!secret || !safeEqual(secret, given)) return json({ error: 'Unauthorized' }, 401)

  const body = await req.json().catch(() => ({}))

  // ── Ad-hoc / test send ─────────────────────────────────────────────────────
  if (body?.churchId) {
    const n: Notif = {
      church_id: String(body.churchId),
      kind: 'test',
      title: String(body.title ?? 'ChurchTrakr test 🔔').slice(0, 120),
      body:  String(body.body  ?? 'Push notifications are working on this device.').slice(0, 300),
      url:   String(body.url   ?? '/dashboard'),
    }
    if (!n.url.startsWith('/')) n.url = '/dashboard'
    return json(await pushToChurch(n))
  }

  // ── Scheduled run ──────────────────────────────────────────────────────────
  const { data: due, error } = await supabase.rpc('claim_due_notifications')
  if (error) {
    console.error('claim_due_notifications failed', error)
    return json({ error: error.message }, 500)
  }

  let sent = 0, failed = 0
  for (const n of (due ?? []) as Notif[]) {
    try {
      const r = await pushToChurch(n)
      sent += r.sent; failed += r.failed
    } catch (err) {
      failed++
      console.error('pushToChurch failed', n.church_id, (err as Error).message)
    }
  }
  return json({ claimed: due?.length ?? 0, sent, failed })
})
