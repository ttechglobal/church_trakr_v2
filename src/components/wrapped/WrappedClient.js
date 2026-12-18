'use client'

import { useState, useRef, useCallback } from 'react'
import { Download, ChevronRight, ChevronLeft } from 'lucide-react'

// Brand palette only. Slides alternate dark / light for rhythm; the last slide is always dark.
const DARK  = { bg: '#1a3a2a', fg: '#f7f5f0', kicker: '#c9a84c', sub: 'rgba(247,245,240,0.78)', dots: true }
const MID   = { bg: '#2d5a42', fg: '#f7f5f0', kicker: '#e8d5a0', sub: 'rgba(247,245,240,0.82)', dots: true }
const LIGHT = { bg: '#f7f5f0', fg: '#1a3a2a', kicker: '#7a5c12', sub: '#5b7062', dots: false }
const PALETTE = [DARK, LIGHT, MID, LIGHT, DARK, MID]

const DOTS = {
  backgroundImage: 'radial-gradient(circle at 1px 1px, rgba(255,255,255,0.06) 1px, transparent 0)',
  backgroundSize: '24px 24px',
}

function Mark({ size = 48 }) {
  return (
    <div style={{ width: size, height: size, borderRadius: size / 3, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(201,168,76,0.15)', border: '1px solid rgba(201,168,76,0.3)' }}>
      <svg width={size / 2} height={size / 2} viewBox="0 0 24 24" fill="none" aria-hidden>
        <path d="M12 3v18M3 12h18" stroke="#c9a84c" strokeWidth="2" strokeLinecap="round" />
      </svg>
    </div>
  )
}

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

  const digits    = query.replace(/\D/g, '')
  const isPhone   = digits.length >= 10 && digits.length >= query.replace(/\s/g, '').length - 1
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
      const canvas = await html2canvas(cardRef.current, { scale: 2, backgroundColor: '#1a3a2a', useCORS: true })
      const a = document.createElement('a')
      a.download = `${w.firstName}-${year}-church-wrapped.png`
      a.href = canvas.toDataURL('image/png')
      a.click()
    } finally { setSaving(false) }
  }, [w, year])

  // ── Shared forest shell (same look as the login screen) ──
  const Shell = ({ children }) => (
    <main className="min-h-dvh bg-forest flex flex-col" style={{ position: 'relative' }}>
      <div aria-hidden style={{ position: 'fixed', inset: 0, pointerEvents: 'none', opacity: 1, ...DOTS }} />
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 py-12">
        <div className="mb-8 flex flex-col items-center gap-3">
          <Mark />
          <span className="text-gold font-display text-2xl font-semibold" style={{ letterSpacing: '-0.02em' }}>ChurchTrakr</span>
        </div>
        {children}
      </div>
    </main>
  )

  // ── Inactive link ──
  if (!churchName) {
    return (
      <Shell>
        <div className="w-full max-w-sm rounded-3xl p-8 text-center" style={{ background: 'rgba(247,245,240,0.97)', boxShadow: '0 24px 80px rgba(0,0,0,0.4)' }}>
          <h1 className="font-display text-2xl font-semibold text-forest">This link isn't active</h1>
          <p className="text-sm text-forest-muted mt-2">Ask your church to check the Wrapped link.</p>
        </div>
      </Shell>
    )
  }

  // ── Lookup form ──
  if (!w) {
    return (
      <Shell>
        <form onSubmit={lookup} className="w-full max-w-sm rounded-3xl p-8 space-y-4"
          style={{ background: 'rgba(247,245,240,0.97)', boxShadow: '0 24px 80px rgba(0,0,0,0.4)' }}>
          <div>
            <p className="text-xs font-semibold uppercase" style={{ letterSpacing: '0.08em', color: '#7a5c12' }}>{churchName}</p>
            <h1 className="font-display text-2xl font-semibold text-forest mt-1">Your {year} Wrapped</h1>
            <p className="text-sm text-forest-muted mt-1">See your year in church. Enter your phone number, or your name and the last 4 digits of your number.</p>
          </div>

          <div>
            <label htmlFor="wq" className="input-label">Phone number or full name</label>
            <input id="wq" className="input" placeholder="0803 123 4567" value={query}
              onChange={e => { setQuery(e.target.value); setError('') }} autoComplete="off" required />
          </div>

          {needLast4 && (
            <div>
              <label htmlFor="wl" className="input-label">Last 4 digits of your phone number</label>
              <input id="wl" className="input" inputMode="numeric" maxLength={4} placeholder="4567" value={last4}
                onChange={e => { setLast4(e.target.value.replace(/\D/g, '')); setError('') }} required />
            </div>
          )}

          {error && <p role="alert" className="text-sm" style={{ color: '#b91c1c' }}>{error}</p>}

          <button className="btn btn-primary btn-lg w-full" disabled={busy || !query.trim() || (needLast4 && last4.length !== 4)}>
            {busy ? 'Finding you…' : 'Show my Wrapped'}
          </button>
          <p className="text-xs text-mist text-center">Only you can see your own Wrapped.</p>
        </form>
      </Shell>
    )
  }

  // ── Story ──
  const slides = buildSlides(w)
  const last   = i === slides.length - 1
  const cur    = slides[i]
  const t      = last ? DARK : PALETTE[i % PALETTE.length]
  const track  = t.dots ? 'rgba(255,255,255,0.25)' : 'rgba(26,58,42,0.15)'
  const fill   = t.dots ? '#c9a84c' : '#1a3a2a'

  return (
    <main style={{ minHeight: '100dvh', position: 'relative', overflow: 'hidden', background: t.bg, color: t.fg, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, transition: 'background .3s', ...(t.dots ? DOTS : {}) }}>
      <div style={{ position: 'absolute', top: 14, left: 16, right: 16, display: 'flex', gap: 4 }} aria-hidden>
        {slides.map((_, k) => <div key={k} style={{ flex: 1, height: 3, borderRadius: 2, background: k <= i ? fill : track }} />)}
      </div>

      <div key={i} className="animate-slide-up" style={{ textAlign: 'center', maxWidth: 380 }}>
        <p style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', color: t.kicker, margin: 0 }}>{cur.kicker}</p>
        <h1 className="font-display" style={{ fontSize: 'clamp(44px, 14vw, 72px)', fontWeight: 700, lineHeight: 1.05, letterSpacing: '-0.02em', margin: '14px 0 12px', color: t.fg }}>{cur.big}</h1>
        <div aria-hidden style={{ width: 40, height: 2, background: '#c9a84c', margin: '0 auto 14px', borderRadius: 1 }} />
        <p style={{ fontSize: 16, lineHeight: 1.55, color: t.sub, margin: 0 }}>{cur.sub}</p>

        {last && (
          <div style={{ marginTop: 28, display: 'grid', gap: 8 }}>
            <button className="btn btn-gold btn-lg w-full" onClick={download} disabled={saving}>
              <Download size={18} /> {saving ? 'Preparing…' : 'Download my card'}
            </button>
            <button className="btn btn-ghost" style={{ color: t.fg }} onClick={() => { setW(null); setQuery(''); setLast4('') }}>Done</button>
          </div>
        )}
      </div>

      <div style={{ position: 'absolute', bottom: 22, left: 0, right: 0, display: 'flex', justifyContent: 'center', gap: 10 }}>
        <button aria-label="Previous" className="btn btn-outline" style={{ width: 48, padding: 0, color: t.fg, borderColor: track }} onClick={() => setI(Math.max(0, i - 1))} disabled={i === 0}><ChevronLeft size={20} /></button>
        {!last && <button aria-label="Next" className="btn btn-gold" style={{ width: 48, padding: 0 }} onClick={() => setI(i + 1)}><ChevronRight size={20} /></button>}
      </div>
      {!last && <div onClick={() => setI(i + 1)} style={{ position: 'absolute', inset: '60px 0 100px 35%' }} aria-hidden />}
      {i > 0 && !last && <div onClick={() => setI(i - 1)} style={{ position: 'absolute', inset: '60px 65% 100px 0' }} aria-hidden />}

      {/* Off-screen share card, rendered to an image by html2canvas */}
      <div style={{ position: 'fixed', left: -9999, top: 0 }} aria-hidden>
        <div ref={cardRef} style={{ width: 540, height: 675, padding: 44, boxSizing: 'border-box', background: '#1a3a2a', color: '#f7f5f0', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', fontFamily: 'system-ui, sans-serif', ...DOTS }}>
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.12em', color: '#c9a84c' }}>{w.churchName}</div>
            <div style={{ fontFamily: 'Georgia, serif', fontSize: 52, fontWeight: 700, lineHeight: 1.08, letterSpacing: '-0.02em', marginTop: 14, color: '#f7f5f0' }}>{w.firstName}'s<br />{w.year} Wrapped</div>
            <div style={{ width: 48, height: 2, background: '#c9a84c', marginTop: 28 }} />
          </div>
          <div style={{ display: 'grid', gap: 20 }}>
            {cardStats(w).map(([n, label]) => (
              <div key={label} style={{ display: 'flex', alignItems: 'baseline', gap: 14 }}>
                <span style={{ fontFamily: 'Georgia, serif', fontSize: 60, fontWeight: 700, lineHeight: 1 }}>{n}</span>
                <span style={{ fontSize: 20, color: 'rgba(247,245,240,0.78)' }}>{label}</span>
              </div>
            ))}
          </div>
          <div style={{ fontFamily: 'Georgia, serif', fontSize: 22, fontWeight: 700, color: '#c9a84c' }}>ChurchTrakr</div>
        </div>
      </div>
    </main>
  )
}
