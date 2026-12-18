/**
 * POST /api/wrapped/lookup   (public — no login)
 * Body: { slug, query, last4? }
 *   query = full phone number, OR a name (then last4 is required).
 * Never lists members; any failure gives the same generic message.
 */
import { createHash } from 'node:crypto'
import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { matchMember, computeWrapped } from '@/lib/wrapped'

const MAX_FAILS_PER_HOUR = 8
const NOT_FOUND = "We couldn't find you. Check the spelling, or try your full phone number."

function ipHash(request) {
  const ip = (request.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown'
  return createHash('sha256').update(ip + (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '')).digest('hex').slice(0, 32)
}

export async function POST(request) {
  const body  = await request.json().catch(() => ({}))
  const slug  = typeof body.slug  === 'string' ? body.slug.trim().toLowerCase().slice(0, 80) : ''
  const query = typeof body.query === 'string' ? body.query.slice(0, 80) : ''
  const last4 = typeof body.last4 === 'string' ? body.last4.slice(0, 8)  : ''
  if (!slug || !query.trim()) return NextResponse.json({ error: NOT_FOUND }, { status: 400 })

  const admin = createAdminClient()
  const { data: church } = await admin.from('churches')
    .select('id, name, wrapped_enabled')
    .eq('wrapped_slug', slug).maybeSingle()
  if (!church || !church.wrapped_enabled) {
    return NextResponse.json({ error: 'This Wrapped link is not active.' }, { status: 404 })
  }

  // Rate limit: too many failed lookups from one IP in the last hour
  const ip = ipHash(request)
  const since = new Date(Date.now() - 3600_000).toISOString()
  const { count: fails } = await admin.from('wrapped_attempts')
    .select('id', { count: 'exact', head: true })
    .eq('ip_hash', ip).eq('ok', false).gte('created_at', since)
  if ((fails ?? 0) >= MAX_FAILS_PER_HOUR) {
    return NextResponse.json({ error: 'Too many tries. Please wait a bit and try again.' }, { status: 429 })
  }

  const { data: members } = await admin.from('members')
    .select('id, name, phone, created_at, wrapped_excluded')
    .eq('church_id', church.id).eq('wrapped_excluded', false)
    .limit(5000)

  const { member, ambiguous } = matchMember(members ?? [], { query, last4 })
  if (!member) {
    await admin.from('wrapped_attempts').insert({ church_id: church.id, ip_hash: ip, ok: false })
    return NextResponse.json({
      error: ambiguous ? 'More than one person matches. Please use your full phone number.' : NOT_FOUND,
    }, { status: 404 })
  }

  const year  = new Date().getUTCFullYear()
  const start = `${year}-01-01`, end = `${year}-12-31`
  const sessions = []
  for (let from = 0; from < 10000; from += 1000) {
    const { data, error } = await admin.from('attendance_sessions')
      .select('date, attendance_records(member_id, present)')
      .eq('church_id', church.id).gte('date', start).lte('date', end)
      .order('date').range(from, from + 999)
    if (error) return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
    for (const s of data ?? []) sessions.push({ date: s.date, records: s.attendance_records ?? [] })
    if (!data || data.length < 1000) break
  }

  await admin.from('wrapped_attempts').insert({ church_id: church.id, ip_hash: ip, ok: true })

  return NextResponse.json({
    wrapped: computeWrapped({ sessions, member, year, churchName: church.name, memberCreatedAt: member.created_at }),
  })
}
