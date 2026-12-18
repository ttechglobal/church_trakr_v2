// Attendance Wrapped — pure stats + matching helpers (no I/O, easy to test).

const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December']

/** Digits only, comparable across 0803…, +234803…, 803… */
export function phoneKey(raw) {
  const c = String(raw ?? '').replace(/\D/g, '')
  if (c.length < 10) return null
  return c.slice(-10)
}

function words(s) {
  return String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/).filter(Boolean)
}

/**
 * Find the member a visitor means. Never lists candidates.
 *  - full phone number  -> exact match
 *  - name + last 4 digits -> every typed word must appear in the name AND phone must end in those digits
 * Returns { member } | { ambiguous: true } | { member: null }
 */
export function matchMember(members, { query, last4 }) {
  const q = String(query ?? '').trim()
  if (!q) return { member: null }
  const digits = q.replace(/\D/g, '')
  let hits = []

  if (digits.length >= 10 && digits.length >= q.replace(/\s/g, '').length - 1) {
    const key = phoneKey(q)
    hits = members.filter(m => phoneKey(m.phone) === key)
  } else {
    const l4 = String(last4 ?? '').replace(/\D/g, '')
    const qw = words(q)
    if (l4.length !== 4 || qw.length === 0 || q.length < 3) return { member: null }
    hits = members.filter(m => {
      const nw = words(m.name)
      const pk = phoneKey(m.phone)
      return pk && pk.endsWith(l4) && qw.every(w => nw.some(n => n.startsWith(w)))
    })
  }
  if (hits.length === 1) return { member: hits[0] }
  if (hits.length > 1)  return { member: null, ambiguous: true }
  return { member: null }
}

/**
 * sessions: [{ date:'YYYY-MM-DD', records:[{member_id, present}] }] (already filtered to the year)
 * member:   { id, name, created_at }
 */
export function computeWrapped({ sessions, member, year, churchName, memberCreatedAt }) {
  const serviceDates = [...new Set(sessions.map(s => s.date))].sort()

  // member -> Set of dates present, across the whole church
  const presentByMember = new Map()
  let churchPresent = 0
  const perDate = new Map()
  for (const s of sessions) {
    for (const r of s.records ?? []) {
      if (!r.present || !r.member_id) continue
      churchPresent++
      perDate.set(s.date, (perDate.get(s.date) ?? 0) + 1)
      if (!presentByMember.has(r.member_id)) presentByMember.set(r.member_id, new Set())
      presentByMember.get(r.member_id).add(s.date)
    }
  }

  const mine = presentByMember.get(member.id) ?? new Set()
  const attended = mine.size

  // streaks over the church's service calendar
  let longest = 0, run = 0, longestEnd = null
  for (const d of serviceDates) {
    if (mine.has(d)) { run++; if (run > longest) { longest = run; longestEnd = d } }
    else run = 0
  }
  let current = 0
  for (let i = serviceDates.length - 1; i >= 0 && mine.has(serviceDates[i]); i--) current++

  // best month
  const byMonth = Array(12).fill(0)
  for (const d of mine) byMonth[Number(d.slice(5, 7)) - 1]++
  const bestIdx = byMonth.indexOf(Math.max(...byMonth))
  const bestMonth = attended > 0 ? { name: MONTHS[bestIdx], count: byMonth[bestIdx] } : null

  const sortedMine = [...mine].sort()
  const first = sortedMine[0] ?? null

  // comeback: biggest gap (in service days) between two attended dates
  let comeback = null
  for (let i = 1; i < sortedMine.length; i++) {
    const a = serviceDates.indexOf(sortedMine[i - 1]), b = serviceDates.indexOf(sortedMine[i])
    const gap = b - a - 1
    if (gap >= 3 && (!comeback || gap > comeback.gap)) comeback = { gap, date: sortedMine[i] }
  }

  // percentile — only ever surfaced for the top tier
  const counts = [...presentByMember.values()].map(s => s.size)
  let topPercent = null
  if (attended > 0 && counts.length >= 10) {
    const above = counts.filter(c => c > attended).length
    const pct = Math.max(1, Math.round(((above + 1) / counts.length) * 100))
    if (pct <= 25) topPercent = pct <= 5 ? 5 : pct <= 10 ? 10 : pct <= 20 ? 20 : 25
  }

  const rate = serviceDates.length ? Math.round((attended / serviceDates.length) * 100) : 0
  let biggestSunday = null
  for (const [d, n] of perDate) if (!biggestSunday || n > biggestSunday.count) biggestSunday = { date: d, count: n }

  const tooFew = serviceDates.length < 5            // church barely used attendance this year
  const welcome = tooFew || attended < 3            // gentle version

  const memberYears = memberCreatedAt
    ? Math.floor((Date.UTC(year, 11, 31) - new Date(memberCreatedAt).getTime()) / (365.25 * 864e5))
    : 0

  const persona = pickPersona({ attended, rate, longest, comeback, topPercent, welcome })

  return {
    year, churchName, byMonth, persona,
    firstName: String(member.name ?? '').trim().split(/\s+/)[0] || 'Friend',
    attended, serviceCount: serviceDates.length, rate,
    longestStreak: longest, longestStreakEnd: longestEnd, currentStreak: current,
    bestMonth, firstDate: first, comeback, topPercent, welcome, tooFew,
    memberYears: memberYears >= 1 ? memberYears : 0,
    church: {
      totalPresent: churchPresent,
      activeMembers: presentByMember.size,
      biggestSunday,
    },
  }
}

/**
 * A positive "attendance personality", like Spotify's listening personalities.
 * Every member gets a flattering one; rankings are never used for low attenders.
 */
export function pickPersona({ attended, rate, longest, comeback, topPercent, welcome }) {
  if (welcome) {
    return attended > 0
      ? { key: 'newcomer', title: 'The Newcomer', blurb: 'Your story with us is just beginning, and we are glad you are here.' }
      : { key: 'welcomed', title: 'The Welcomed', blurb: 'There is always a seat for you. We would love to see you again.' }
  }
  if (topPercent && topPercent <= 10) return { key: 'pillar',  title: 'The Pillar',         blurb: 'When the doors open, you are already there.' }
  if (longest >= 8)                   return { key: 'streak',  title: 'The Streak Keeper',  blurb: 'Week after week, you kept showing up.' }
  if (comeback && comeback.gap >= 3)  return { key: 'comeback', title: 'The Comeback',      blurb: 'You were away for a season, and you came back. That matters.' }
  if (rate >= 75)                     return { key: 'anchor',  title: 'The Anchor',         blurb: 'Steady and dependable. People notice when you are in your seat.' }
  return                                     { key: 'faithful', title: 'The Faithful',      blurb: 'Every Sunday you came was a Sunday that counted.' }
}
