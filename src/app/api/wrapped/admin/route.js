/**
 * GET   /api/wrapped/admin  -> { enabled, slug, excluded:[{id,name}] }
 * PATCH /api/wrapped/admin  -> { enabled?, excludeIds? }  (slug is created on first enable)
 */
import { NextResponse } from 'next/server'
import { withAuth } from '@/lib/apiAuth'

function makeSlug(name) {
  const base = String(name ?? 'church').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'church'
  return `${base}-${Math.random().toString(36).slice(2, 7)}`
}

async function snapshot(admin, churchId) {
  const { data: c } = await admin.from('churches').select('wrapped_enabled, wrapped_slug').eq('id', churchId).single()
  const { data: ex } = await admin.from('members').select('id, name').eq('church_id', churchId).eq('wrapped_excluded', true)
  return { enabled: !!c?.wrapped_enabled, slug: c?.wrapped_slug ?? null, excluded: ex ?? [] }
}

export const GET = withAuth(async (request, { church, admin }) => {
  const q = new URL(request.url).searchParams.get('q')?.trim().replace(/[%,()]/g, '').slice(0, 40)
  if (q && q.length >= 2) {
    const { data } = await admin.from('members').select('id, name, wrapped_excluded')
      .eq('church_id', church.id).ilike('name', `%${q}%`).order('name').limit(8)
    return NextResponse.json({ results: data ?? [] })
  }
  return NextResponse.json(await snapshot(admin, church.id))
})

export const PATCH = withAuth(async (request, { church, admin }) => {
  const body = await request.json().catch(() => ({}))

  if (typeof body.enabled === 'boolean') {
    const { data: c } = await admin.from('churches').select('wrapped_slug, name').eq('id', church.id).single()
    const updates = { wrapped_enabled: body.enabled }
    if (body.enabled && !c?.wrapped_slug) updates.wrapped_slug = makeSlug(c?.name)
    const { error } = await admin.from('churches').update(updates).eq('id', church.id)
    if (error) return NextResponse.json({ error: 'Could not save' }, { status: 500 })
  }

  // excludeIds: { add:[ids], remove:[ids] } — always scoped to this church
  if (body.exclude && typeof body.exclude === 'object') {
    const clean = a => (Array.isArray(a) ? a.filter(x => typeof x === 'string').slice(0, 200) : [])
    for (const [ids, val] of [[clean(body.exclude.add), true], [clean(body.exclude.remove), false]]) {
      if (!ids.length) continue
      const { error } = await admin.from('members').update({ wrapped_excluded: val })
        .eq('church_id', church.id).in('id', ids)
      if (error) return NextResponse.json({ error: 'Could not save' }, { status: 500 })
    }
  }

  return NextResponse.json(await snapshot(admin, church.id))
})
