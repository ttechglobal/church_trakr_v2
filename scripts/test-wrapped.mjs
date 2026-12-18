import assert from 'node:assert/strict'
import { matchMember, computeWrapped, phoneKey } from '../src/lib/wrapped.js'

const members = [
  { id: 'a', name: 'Adaeze Okafor', phone: '08031234567' },
  { id: 'b', name: 'Adam Bello',    phone: '+2348039999999' },
  { id: 'c', name: 'Adaeze Okeke',  phone: '08051114567' },
]
assert.equal(phoneKey('+234 803 123 4567'), '8031234567')
assert.equal(matchMember(members, { query: '803 123 4567' }).member.id, 'a')
assert.equal(matchMember(members, { query: '+2348039999999' }).member.id, 'b')
assert.equal(matchMember(members, { query: 'adaeze okafor', last4: '4567' }).member.id, 'a')
assert.equal(matchMember(members, { query: 'adaeze', last4: '4567' }).ambiguous, true)  // two Adaezes end 4567
assert.equal(matchMember(members, { query: 'adaeze okafor' }).member, null)              // no last4 -> refuse
assert.equal(matchMember(members, { query: 'adaeze okafor', last4: '0000' }).member, null)
assert.equal(matchMember(members, { query: 'ab' , last4: '4567' }).member, null)

// 12 Sundays, member a present at 1-6,8,9,10 ; 11 other members present always
const dates = Array.from({ length: 12 }, (_, i) => `2026-0${i < 9 ? i + 1 : 9}-${String(i + 1).padStart(2, '0')}`).map((d, i) => `2026-${String(Math.floor(i / 4) + 1).padStart(2, '0')}-${String((i % 4) * 7 + 1).padStart(2, '0')}`)
const aPresent = new Set([0,1,2,3,4,5,7,8,9])
const sessions = dates.map((date, i) => ({
  date,
  records: [
    { member_id: 'a', present: aPresent.has(i) },
    ...Array.from({ length: 11 }, (_, k) => ({ member_id: 'x' + k, present: true })),
  ],
}))
const w = computeWrapped({ sessions, member: { id: 'a', name: 'Adaeze Okafor' }, year: 2026, churchName: 'Test', memberCreatedAt: '2022-01-01' })
assert.equal(w.firstName, 'Adaeze')
assert.equal(w.attended, 9)
assert.equal(w.longestStreak, 6)
assert.equal(w.currentStreak, 0)
assert.equal(w.welcome, false)
assert.equal(w.topPercent, null)      // 9 < 12 attended by the others -> not top tier
assert.equal(w.memberYears, 4)
assert.equal(w.byMonth.length, 12)
assert.equal(w.byMonth.reduce((a, b) => a + b, 0), 9)
assert.equal(w.persona.key, 'anchor')   // 9/12 = 75% attendance, streak 6 < 8, no big gap

const none = computeWrapped({ sessions, member: { id: 'zz', name: 'New Person' }, year: 2026, churchName: 'Test' })
assert.equal(none.attended, 0); assert.equal(none.welcome, true); assert.equal(none.persona.key, 'welcomed')
console.log('wrapped tests passed')
