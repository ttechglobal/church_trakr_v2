/**
 * GET /api/notifications/prefs  → { prefs, timezone }
 * PUT /api/notifications/prefs  ← { prefs?: {key: boolean}, timezone?: 'Africa/Lagos' }
 *
 * Stored on the church so the scheduled sender (Supabase) can honour them.
 */
import { NextResponse } from 'next/server'
import { withAuth }     from '@/lib/apiAuth'

const PREF_KEYS = ['sundayMorning', 'sundayAfternoon', 'sundayFollowUp', 'dailyFollowUp']

function validTimezone(tz) {
  if (typeof tz !== 'string' || tz.length > 64) return false
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true } catch { return false }
}

export const GET = withAuth(async (_request, { church, admin }) => {
  const { data, error } = await admin.from('churches')
    .select('notification_prefs, timezone').eq('id', church.id).single()
  if (error) throw error
  return NextResponse.json({ prefs: data.notification_prefs ?? {}, timezone: data.timezone })
})

export const PUT = withAuth(async (request, { church, admin }) => {
  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Invalid body' }, { status: 400 })

  const update = {}

  if (body.prefs !== undefined) {
    if (!body.prefs || typeof body.prefs !== 'object') return NextResponse.json({ error: 'Invalid prefs' }, { status: 400 })
    // Merge into what is stored so a partial update never wipes other toggles.
    const { data } = await admin.from('churches').select('notification_prefs').eq('id', church.id).single()
    const next = { ...(data?.notification_prefs ?? {}) }
    for (const k of PREF_KEYS) if (typeof body.prefs[k] === 'boolean') next[k] = body.prefs[k]
    update.notification_prefs = next
  }

  if (body.timezone !== undefined) {
    if (!validTimezone(body.timezone)) return NextResponse.json({ error: 'Invalid timezone' }, { status: 400 })
    update.timezone = body.timezone
  }

  if (Object.keys(update).length) {
    const { error } = await admin.from('churches').update(update).eq('id', church.id)
    if (error) throw error
  }
  return NextResponse.json({ success: true })
})
