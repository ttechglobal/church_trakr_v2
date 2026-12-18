'use client'

import { useState, useRef, useCallback } from 'react'
import { Download, ChevronRight, ChevronLeft } from 'lucide-react'

const BG = [
  ['#1a3a2a', '#2d5a42'], ['#3d2a5a', '#6b4a9a'], ['#7a3b12', '#c9792a'],
  ['#0f3a4a', '#1f7a8c'], ['#5a1f3a', '#a83a6a'], ['#1a3a2a', '#c9a84c'],
]

function fmtDate(d) {
  if (!d) return ''
  return new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })
}

/** Builds the story slides from the computed stats. Every slide is positive. */
function buildSlides(w) {
  const s = []
  s.push({ kicker: `${w.year} Wrapped`, big: `Hi ${w.firstName}`, sub: `Here's your year at ${w.churchName}.` })

  if (w.welcome) {
    s.push({ kicker: 'Your year', big: w.attended > 0 ? `${w.attended}` : 'Welcome', sub: w.attended > 0
      ? `time${w.attended === 1 ? '' : 's'} you showed up this year. Every one counted.`
      : `We're glad you're part of ${w.churchName}. Your story starts here.` })
    s.push({ kicker: 'Next year', big: 'Your seat is ready', sub: 'We would love to see you again.' })
  } else {
    s.push({ kicker: 'You showed up', big: String(w.attended), sub: `Sundays in ${w.year}${w.serviceCount ? `, out of ${w.serviceCount}` : ''}. That's ${w.rate}%.` })
    if (w.longestStreak >= 2) s.push({ kicker: 'Your streak', big: `${w.longestStreak} in a row`, sub: w.longestStreakEnd ? `Your longest run ended around ${fmtDate(w.longestStreakEnd)}.` : 'Consistency is a gift.' })
    if (w.bestMonth) s.push({ kicker: 'Your best month', big: w.bestMonth.name, sub: `${w.bestMonth.count} time${w.bestMonth.count === 1 ? '' : 's'} in church.` })
    if (w.comeback) s.push({ kicker: 'The comeback', big: 'You came back', sub: `After a break, you were there again on ${fmtDate(w.comeback.date)}. We noticed, and we were glad.` })
    if (w.topPercent) s.push({ kicker: 'Among the most faithful', big: `Top ${w.topPercent}%`, sub: `You're in the top ${w.topPercent}% of ${w.churchName} for attendance.` })
    if (w.memberYears) s.push({ kicker: 'Your journey', big: `${w.memberYears} year${w.memberYears === 1 ? '' : 's'}`, sub: `with ${w.churchName}. Thank you for staying.` })
  }

  if (w.church.totalPresent > 0 && !w.tooFew) {
    s.push({ kicker: 'Together', big: w.church.totalPresent.toLocaleString(), sub: `check-ins across the church this year, from ${w.church.activeMembers.toLocaleString()} people. You're part of that.` })
  }
  s.push({ kicker: 'Thank you', big: `See you in ${w.year + 1}`, sub: w.churchName, final: true })
  return s
}

/** The shareable card — shows only flattering stats, never a phone number. */
function cardStats(w) {
  if (w.welcome) return [[w.attended || '—', 'times in church']]
  const out = [[w.attended, 'Sundays']]
  if (w.longestStreak >= 2) out.push([w.longestStreak, 'week streak'])
  if (w.bestMonth) out.push([w.bestMonth.name.slice(0, 3), 'best month'])
  if (w.topPercent) out.push([`Top ${w.topPercent}%`, 'most faithful'])
  return out.slice(0, 3)
}

export default function WrappedClient({ slug, churchName, year }) {
  const [query, setQuery]   = useState('')
  const [last4, setLast4]   = useState('')
  const [busy, setBusy]     = useState(false)
  const [error, setError]   = useState('')
  const [w, setW]           = useState(null)
  const [i, setI]           = useState(0)
  const [saving, setSaving] = useState(false)
  const cardRef = useRef(null)

  const digits   = query.replace(/\D/g, '')
  const isPhone  = digits.length >= 10 && digits.length >= query.replace(/\s/g, '').length - 1
  const needLast4 = query.trim().length > 0 && !isPhone

  async function lookup(e) {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      const res  = await fetch('/api/wrapped/lookup', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug, query, last4 }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Something went wrong')
      setW(data.wrapped); setI(0)
    } catch (err) { setError(err.message) }
    finally { setBusy(false) }
  }

  const download = useCallback(async () => {
    if (!cardRef.current) return
    setSaving(true)
    try {
      const html2canvas = (await import('html2canvas')).default
      const canvas = await html2canvas(cardRef.current, { scale: 2, backgroundColor: null, useCORS: true })
      const a = document.createElement('a')
      a.download = `${w.firstName}-${year}-church-wrapped.png`
      a.href = canvas.toDataURL('image/png')
      a.click()
    } finally { setSaving(false) }
  }, [w, year])

  // ── Inactive link ──
  if (!churchName) {
    return (
      <main style={shell}>
        <div style={{ textAlign: 'center', maxWidth: 360 }}>
          <h1 className="font-display" style={{ fontSize: 28 }}>This link isn't active</h1>
          <p style={{ opacity: .75, marginTop: 8 }}>Ask your church to check the Wrapped link.</p>
        </div>
      </main>
    )
  }

  // ── Lookup form ──
  if (!w) {
    return (
      <main style={shell}>
        <form onSubmit={lookup} style={{ width: '100%', maxWidth: 380 }}>
          <p style={{ letterSpacing: '.18em', fontSize: 12, textTransform: 'uppercase', color: '#e8d5a0' }}>{churchName}</p>
          <h1 className="font-display" style={{ fontSize: 40, lineHeight: 1.1, margin: '8px 0 6px' }}>Your {year} Wrapped</h1>
          <p style={{ opacity: .8, marginBottom: 24 }}>See your year in church. Enter your phone number, or your name and the last 4 digits of your number.</p>

          <label htmlFor="wq" className="sr-only" style={srOnly}>Phone number or name</label>
          <input id="wq" className="input" placeholder="Phone number or full name" value={query}
            onChange={e => { setQuery(e.target.value); setError('') }} autoComplete="off" required />

          {needLast4 && (
            <>
              <label htmlFor="wl" style={srOnly}>Last 4 digits of your phone number</label>
              <input id="wl" className="input" style={{ marginTop: 10 }} inputMode="numeric" maxLength={4}
                placeholder="Last 4 digits of your phone number" value={last4}
                onChange={e => { setLast4(e.target.value.replace(/\D/g, '')); setError('') }} required />
            </>
          )}

          {error && <p role="alert" style={{ color: '#fecaca', marginTop: 12, fontSize: 14 }}>{error}</p>}

          <button className="btn btn-gold btn-lg" style={{ width: '100%', marginTop: 16 }}
            disabled={busy || !query.trim() || (needLast4 && last4.length !== 4)}>
            {busy ? 'Finding you…' : 'Show my Wrapped'}
          </button>
          <p style={{ opacity: .55, fontSize: 12, marginTop: 14 }}>Only you can see your own wrapped. Nothing is shared unless you download it.</p>
        </form>
      </main>
    )
  }

  // ── Story ──
  const slides = buildSlides(w)
  const last   = i === slides.length - 1
  const cur    = slides[i]
  const [c1, c2] = BG[i % BG.length]

  return (
    <main style={{ ...shell, background: `linear-gradient(160deg, ${c1}, ${c2})`, transition: 'background .4s' }}>
      <div style={{ position: 'absolute', top: 14, left: 16, right: 16, display: 'flex', gap: 4 }} aria-hidden>
        {slides.map((_, k) => <div key={k} style={{ flex: 1, height: 3, borderRadius: 2, background: k <= i ? '#fff' : 'rgba(255,255,255,.3)' }} />)}
      </div>

      <div key={i} style={{ textAlign: 'center', maxWidth: 380, animation: 'slideUp .4s cubic-bezier(.16,1,.3,1)' }}>
        <p style={{ letterSpacing: '.18em', fontSize: 12, textTransform: 'uppercase', color: '#e8d5a0' }}>{cur.kicker}</p>
        <h1 className="font-display" style={{ fontSize: 'clamp(44px, 14vw, 72px)', lineHeight: 1.05, margin: '14px 0' }}>{cur.big}</h1>
        <p style={{ fontSize: 17, opacity: .88, lineHeight: 1.5 }}>{cur.sub}</p>

        {last && (
          <div style={{ marginTop: 28 }}>
            <button className="btn btn-gold btn-lg" style={{ width: '100%' }} onClick={download} disabled={saving}>
              <Download size={18} /> {saving ? 'Preparing…' : 'Download my card'}
            </button>
            <button className="btn btn-ghost" style={{ color: '#fff', marginTop: 8 }} onClick={() => { setW(null); setQuery(''); setLast4('') }}>Done</button>
          </div>
        )}
      </div>

      <div style={{ position: 'absolute', bottom: 22, left: 0, right: 0, display: 'flex', justifyContent: 'center', gap: 12 }}>
        <button aria-label="Previous" className="btn btn-ghost" style={navBtn} onClick={() => setI(Math.max(0, i - 1))} disabled={i === 0}><ChevronLeft /></button>
        {!last && <button aria-label="Next" className="btn" style={{ ...navBtn, background: '#fff', color: '#1a3a2a' }} onClick={() => setI(i + 1)}><ChevronRight /></button>}
      </div>
      {/* tap zones like Stories */}
      {!last && <div onClick={() => setI(i + 1)} style={{ position: 'absolute', inset: '60px 0 100px 35%' }} aria-hidden />}
      {i > 0 && !last && <div onClick={() => setI(i - 1)} style={{ position: 'absolute', inset: '60px 65% 100px 0' }} aria-hidden />}

      {/* Off-screen share card (rendered at 1080x1350 by html2canvas) */}
      <div style={{ position: 'fixed', left: -9999, top: 0 }} aria-hidden>
        <div ref={cardRef} style={{
          width: 540, height: 675, padding: 44, boxSizing: 'border-box', color: '#fff',
          background: 'linear-gradient(160deg,#1a3a2a,#2d5a42 60%,#c9a84c)',
          display: 'flex', flexDirection: 'column', justifyContent: 'space-between', fontFamily: 'system-ui, sans-serif',
        }}>
          <div>
            <div style={{ letterSpacing: '.2em', fontSize: 13, textTransform: 'uppercase', color: '#e8d5a0' }}>{w.churchName}</div>
            <div style={{ fontFamily: 'Georgia, serif', fontSize: 54, lineHeight: 1.05, marginTop: 14 }}>{w.firstName}'s<br />{w.year} Wrapped</div>
          </div>
          <div style={{ display: 'grid', gap: 18 }}>
            {cardStats(w).map(([n, label]) => (
              <div key={label} style={{ display: 'flex', alignItems: 'baseline', gap: 14 }}>
                <span style={{ fontFamily: 'Georgia, serif', fontSize: 64, lineHeight: 1 }}>{n}</span>
                <span style={{ fontSize: 20, opacity: .85 }}>{label}</span>
              </div>
            ))}
          </div>
          <div style={{ fontSize: 14, opacity: .8 }}>Made with Church Trakr</div>
        </div>
      </div>
    </main>
  )
}

const shell = {
  minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center',
  padding: '24px', color: '#fff', position: 'relative', overflow: 'hidden',
  background: 'linear-gradient(160deg,#1a3a2a,#2d5a42)',
}
const navBtn = { width: 48, height: 48, borderRadius: 24, padding: 0, color: '#fff' }
const srOnly = { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }
