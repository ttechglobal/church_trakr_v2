/**
 * GET  /api/notifications          → recent inbox items for the bell (last 30 days, max 30)
 * POST /api/notifications          ← { ids: [uuid] } | { all: true }   mark as read
 */
import { NextResponse } from 'next/server'
import { withAuth }     from '@/lib/apiAuth'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const GET = withAuth(async (_request, { church, admin }) => {
  const since = new Date(Date.now() - 30 * 86400000).toISOString()
  const { data, error } = await admin.from('notifications')
    .select('id, kind, title, body, url, created_at, read_at')
    .eq('church_id', church.id).gte('created_at', since)
    .order('created_at', { ascending: false }).limit(30)
  if (error) throw error
  return NextResponse.json({ notifications: data ?? [] })
})

export const POST = withAuth(async (request, { church, admin }) => {
  const body = await request.json().catch(() => ({}))
  let q = admin.from('notifications').update({ read_at: new Date().toISOString() })
    .eq('church_id', church.id).is('read_at', null)

  if (body.all === true) {
    // everything unread for this church
  } else if (Array.isArray(body.ids) && body.ids.length && body.ids.length <= 100 && body.ids.every(i => UUID.test(i))) {
    q = q.in('id', body.ids)
  } else {
    return NextResponse.json({ error: 'ids or all required' }, { status: 400 })
  }

  const { error } = await q
  if (error) throw error
  return NextResponse.json({ success: true })
})
