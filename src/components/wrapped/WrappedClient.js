'use client'

import { useState, useRef, useCallback, useEffect } from 'react'
import { Download, Share2, ChevronRight, ChevronLeft } from 'lucide-react'

// ── Look: brand palette only. Bold type on flat colour, alternating dark / light. ──
const DARK  = { bg: '#1a3a2a', fg: '#f7f5f0', kicker: '#c9a84c', sub: 'rgba(247,245,240,0.78)', accent: '#c9a84c', track: 'rgba(255,255,255,0.25)', dark: true }
const MID   = { bg: '#2d5a42', fg: '#f7f5f0', kicker: '#e8d5a0', sub: 'rgba(247,245,240,0.82)', accent: '#e8d5a0', track: 'rgba(255,255,255,0.25)', dark: true }
const LIGHT = { bg: '#f7f5f0', fg: '#1a3a2a', kicker: '#7a5c12', sub: '#5b7062',               accent: '#1a3a2a', track: 'rgba(26,58,42,0.15)',   dark: false }
const GOLD  = { bg: '#c9a84c', fg: '#1a3a2a', kicker: '#1a3a2a', sub: 'rgba(26,58,42,0.8)',    accent: '#1a3a2a', track: 'rgba(26,58,42,0.2)',    dark: false }
const PALETTE = { intro: DARK, count: LIGHT, months: DARK, streak: MID, comeback: LIGHT, top: GOLD, journey: DARK, together: LIGHT, persona: GOLD, final: DARK }

const SLIDE_MS = 6500   // auto-advance per slide, like Stories

const DOTS = {
  backgroundImage: 'radial-gradient(circle at 1px 1px, rgba(255,255,255,0.06) 1px, transparent 0)',
  backgroundSize: '24px 24px',
}

// Repeating cross motif (the app's mark) that slowly drifts behind each slide.
function crossPattern(color) {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='72' height='72'><path d='M36 28v16M28 36h16' stroke='${color}' stroke-width='2' stroke-linecap='round' fill='none'/></svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
}

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const CSS = `
@keyframes wr-rise  { from { opacity:0; transform:translateY(22px) } to { opacity:1; transform:none } }
@keyframes wr-rule  { from { transform:scaleX(0) } to { transform:scaleX(1) } }
@keyframes wr-pop   { 0% { opacity:0; transform:scale(.2) } 70% { transform:scale(1.18) } 100% { opacity:1; transform:scale(1) } }
@keyframes wr-grow  { from { transform:scaleY(0) } to { transform:scaleY(1) } }
@keyframes wr-fill  { from { transform:scaleX(0) } to { transform:scaleX(1) } }
@keyframes wr-drift { from { background-position:0 0 } to { background-position:72px 72px } }
@keyframes wr-stamp { 0% { opacity:0; transform:scale(1.5) rotate(-4deg) } 60% { transform:scale(.96) rotate(1deg) } 100% { opacity:1; transform:none } }
.wr-in    { opacity:0; animation: wr-rise .7s cubic-bezier(.16,1,.3,1) both; animation-delay: var(--d, 0ms) }
.wr-rule  { transform-origin:left center; animation: wr-rule .6s cubic-bezier(.16,1,.3,1) both; animation-delay: var(--d, 0ms) }
.wr-pop   { opacity:0; animation: wr-pop .45s cubic-bezier(.16,1,.3,1) both; animation-delay: var(--d, 0ms) }
.wr-grow  { transform-origin:bottom; animation: wr-grow .8s cubic-bezier(.16,1,.3,1) both; animation-delay: var(--d, 0ms) }
.wr-stamp { opacity:0; animation: wr-stamp .7s cubic-bezier(.16,1,.3,1) both; animation-delay: var(--d, 0ms) }
.wr-pattern { animation: wr-drift 40s linear infinite }
.wr-seg > i { display:block; height:100%; border-radius:2px; transform-origin:left center }
@media (prefers-reduced-motion: reduce) {
  .wr-in, .wr-rule, .wr-pop, .wr-grow, .wr-stamp { animation:none !important; opacity:1 !important; transform:none !important }
  .wr-pattern { animation:none !important }
}
`

function usePrefersReducedMotion() {
  const [r, setR] = useState(false)
  useEffect(() => {
    const q = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (!q) return
    setR(q.matches)
    const f = e => setR(e.matches)
    q.addEventListener?.('change', f)
    return () => q.removeEventListener?.('change', f)
  }, [])
  return r
}

/** Counts up from 0 once, like the big numbers in Wrapped. */
function CountUp({ to, delay = 350, duration = 1200, reduced }) {
  const [v, setV] = useState(reduced ? to : 0)
  useEffect(() => {
    if (reduced) { setV(to); return }
    let raf, start = null
    const t0 = setTimeout(() => {
      const tick = ts => {
        if (start === null) start = ts
        const p = Math.min(1, (ts - start) / duration)
        setV(Math.round(to * (1 - Math.pow(1 - p, 3))))
        if (p < 1) raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
    }, delay)
    return () => { clearTimeout(t0); cancelAnimationFrame(raf) }
  }, [to, delay, duration, reduced])
  return <>{v.toLocaleString()}</>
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

/** Builds the story from the computed stats. Every slide is positive. */
function buildSlides(w) {
  const s = []
  s.push({ kind: 'intro', kicker: `${w.year} Wrapped`, text: `Hi ${w.firstName}`, sub: `Here's your year at ${w.churchName}.` })

  if (w.welcome) {
    s.push(w.attended > 0
      ? { kind: 'count', kicker: 'Your year', count: w.attended, sub: `time${w.attended === 1 ? '' : 's'} you showed up this year. Every one counted.` }
      : { kind: 'count', kicker: 'Your year', text: 'Welcome', sub: `We're glad you're part of ${w.churchName}. Your story starts here.` })
  } else {
    s.push({ kind: 'count', kicker: 'You showed up', count: w.attended, sub: `Sundays in ${w.year}${w.serviceCount ? `, out of ${w.serviceCount}` : ''}. That's ${w.rate}%.` })
    if (w.bestMonth) s.push({ kind: 'months', kicker: 'Month by month', text: w.bestMonth.name, sub: `Your best month: ${w.bestMonth.count} time${w.bestMonth.count === 1 ? '' : 's'} in church.`, visual: 'months' })
    if (w.longestStreak >= 2) s.push({ kind: 'streak', kicker: 'Your streak', count: w.longestStreak, suffix: ' in a row', sub: w.longestStreakEnd ? `Your longest run ended around ${fmtDate(w.longestStreakEnd)}.` : 'Consistency is a gift.', visual: 'streak' })
    if (w.comeback) s.push({ kind: 'comeback', kicker: 'The comeback', text: 'You came back', sub: `After a break, you were there again on ${fmtDate(w.comeback.date)}. We noticed, and we were glad.` })
    if (w.topPercent) s.push({ kind: 'top', kicker: 'Among the most faithful', text: `Top ${w.topPercent}%`, sub: `You're in the top ${w.topPercent}% of ${w.churchName} for attendance.` })
    if (w.memberYears) s.push({ kind: 'journey', kicker: 'Your journey', count: w.memberYears, suffix: ` year${w.memberYears === 1 ? '' : 's'}`, sub: `with ${w.churchName}. Thank you for staying.` })
  }

  if (w.church.totalPresent > 0 && !w.tooFew) {
    s.push({ kind: 'together', kicker: 'Together', count: w.church.totalPresent, sub: `check-ins across the church this year, from ${w.church.activeMembers.toLocaleString()} people. You're part of that.` })
  }
  s.push({ kind: 'persona', kicker: 'Your attendance personality', text: w.persona.title, sub: w.persona.blurb, stamp: true })
  s.push({ kind: 'final', kicker: 'Thank you', text: `See you in ${w.year + 1}`, sub: w.churchName })
  return s
}

/** Stats shown on the shareable card — flattering only, never a phone number. */
function cardStats(w) {
  if (w.welcome) return [[w.attended || '—', 'times in church']]
  const out = [[w.attended, 'Sundays']]
  if (w.longestStreak >= 2) out.push([w.longestStreak, 'week streak'])
  if (w.topPercent) out.push([`Top ${w.topPercent}%`, 'most faithful'])
  else if (w.bestMonth) out.push([w.bestMonth.name.slice(0, 3), 'best month'])
  return out.slice(0, 3)
}

// ── Visuals ────────────────────────────────────────────────────────────────────
function StreakDots({ n, t }) {
  const shown = Math.min(n, 24)
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 8, maxWidth: 300, margin: '4px auto 18px' }} aria-hidden>
      {Array.from({ length: shown }, (_, i) => (
        <span key={i} className="wr-pop" style={{ '--d': `${650 + i * 55}ms`, width: 18, height: 18, borderRadius: '50%', background: t.accent }} />
      ))}
    </div>
  )
}

function MonthBars({ data, t, height = 110, barW = 16, gap = 8, delay = 500, letters = true, animate = true, labelSize = 10 }) {
  const max = Math.max(1, ...data)
  const best = data.indexOf(Math.max(...data))
  const col = barW + gap   // each column is wide enough for a 3-letter month
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'center', height: height + (letters ? 24 : 0), margin: '4px auto 18px' }} aria-hidden>
      {data.map((v, i) => (
        <div key={i} style={{ width: col, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', height: '100%' }}>
          <div className={animate ? 'wr-grow' : undefined} style={{ '--d': `${delay + i * 70}ms`, width: barW, height: Math.max(4, (v / max) * height), borderRadius: 5, background: i === best ? '#c9a84c' : t.dark ? 'rgba(247,245,240,0.35)' : 'rgba(26,58,42,0.3)' }} />
          {letters && <span style={{ fontSize: labelSize, marginTop: 6, color: t.sub, fontWeight: i === best ? 700 : 400, whiteSpace: 'nowrap' }}>{MONTH_LABELS[i]}</span>}
        </div>
      ))}
    </div>
  )
}

export default function WrappedClient({ slug, churchName, year }) {
  const [query, setQuery]   = useState('')
  const [last4, setLast4]   = useState('')
  const [busy, setBusy]     = useState(false)
  const [error, setError]   = useState('')
  const [w, setW]           = useState(null)
  const [i, setI]           = useState(0)
  const [held, setHeld]     = useState(false)
  const [saving, setSaving] = useState(false)
  const [canShare, setCanShare] = useState(false)
  const cardRef = useRef(null)
  const press   = useRef(null)
  const reduced = usePrefersReducedMotion()

  const digits    = query.replace(/\D/g, '')
  const isPhone   = digits.length >= 10 && digits.length >= query.replace(/\s/g, '').length - 1
  const needLast4 = query.trim().length > 0 && !isPhone

  useEffect(() => {
    try {
      setCanShare(typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [new File(['x'], 'x.png', { type: 'image/png' })] }))
    } catch { setCanShare(false) }
  }, [])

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

  const slides = w ? buildSlides(w) : []
  const last   = i === slides.length - 1
  const next   = useCallback(() => setI(n => Math.min(n + 1, slides.length - 1)), [slides.length])
  const prev   = useCallback(() => setI(n => Math.max(0, n - 1)), [])

  // keyboard: arrows / space
  useEffect(() => {
    if (!w) return
    const onKey = e => {
      if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); next() }
      else if (e.key === 'ArrowLeft') prev()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [w, next, prev])

  async function cardBlob() {
    const html2canvas = (await import('html2canvas')).default
    const canvas = await html2canvas(cardRef.current, { scale: 2, backgroundColor: '#1a3a2a', useCORS: true })
    return new Promise(res => canvas.toBlob(res, 'image/png'))
  }
  const fileName = w ? `${w.firstName}-${year}-church-wrapped.png` : 'wrapped.png'

  async function download() {
    if (!cardRef.current) return
    setSaving(true)
    try {
      const blob = await cardBlob()
      const a = document.createElement('a')
      a.download = fileName
      a.href = URL.createObjectURL(blob)
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 5000)
    } finally { setSaving(false) }
  }

  async function share() {
    if (!cardRef.current) return
    setSaving(true)
    try {
      const blob = await cardBlob()
      const file = new File([blob], fileName, { type: 'image/png' })
      await navigator.share({ files: [file], text: `My ${year} Wrapped at ${w.churchName}` })
    } catch (e) { if (e?.name !== 'AbortError') console.error(e) }
    finally { setSaving(false) }
  }

  // Hold to pause, quick tap to move (left third = back, rest = forward) — like Stories.
  function onDown(e) { press.current = { t: Date.now() }; setHeld(true) }
  function onUp(e) {
    setHeld(false)
    const p = press.current; press.current = null
    if (!p || Date.now() - p.t > 250) return
    const r = e.currentTarget.getBoundingClientRect()
    ;(e.clientX - r.left) < r.width * 0.35 ? prev() : next()
  }

  // ── Shared forest shell (same look as the login screen) ──
  const Shell = ({ children }) => (
    <main className="min-h-dvh bg-forest flex flex-col" style={{ position: 'relative' }}>
      <div aria-hidden style={{ position: 'fixed', inset: 0, pointerEvents: 'none', ...DOTS }} />
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 py-12">
        <div className="mb-8 flex flex-col items-center gap-3">
          <Mark />
          <span className="text-gold font-display text-2xl font-semibold" style={{ letterSpacing: '-0.02em' }}>ChurchTrakr</span>
        </div>
        {children}
      </div>
    </main>
  )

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
  const cur = slides[i]
  const t   = PALETTE[cur.kind] ?? DARK
  const patternColor = t.dark ? 'rgba(201,168,76,0.10)' : 'rgba(26,58,42,0.07)'

  return (
    <main style={{ minHeight: '100dvh', position: 'relative', overflow: 'hidden', background: t.bg, color: t.fg, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, transition: 'background .35s', touchAction: 'manipulation', userSelect: 'none' }}>
      <style>{CSS}</style>

      {/* drifting cross pattern */}
      <div key={`p${i}`} className="wr-pattern" aria-hidden style={{ position: 'absolute', inset: 0, pointerEvents: 'none', backgroundImage: crossPattern(patternColor), backgroundSize: '72px 72px' }} />

      {/* progress segments: the current one fills over SLIDE_MS and advances */}
      <div style={{ position: 'absolute', top: 14, left: 16, right: 16, display: 'flex', gap: 4, zIndex: 3 }} aria-hidden>
        {slides.map((_, k) => (
          <div key={k} className="wr-seg" style={{ flex: 1, height: 3, borderRadius: 2, background: t.track }}>
            {k < i || (k === i && (last || reduced))
              ? <i style={{ background: t.accent }} />
              : k === i
                ? <i key={`f${i}`} onAnimationEnd={next} style={{ background: t.accent, animation: `wr-fill ${SLIDE_MS}ms linear forwards`, animationPlayState: held ? 'paused' : 'running' }} />
                : null}
          </div>
        ))}
      </div>

      {/* tap / hold surface */}
      <div onPointerDown={onDown} onPointerUp={onUp} onPointerCancel={() => setHeld(false)} onPointerLeave={() => held && setHeld(false)}
        style={{ position: 'absolute', inset: '36px 0 100px 0', zIndex: 1 }} aria-hidden />

      {/* slide content */}
      <div key={i} style={{ position: 'relative', zIndex: 2, textAlign: 'center', maxWidth: 380, width: '100%', pointerEvents: 'none' }}>
        <p className="wr-in" style={{ '--d': '0ms', fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', color: t.kicker, margin: 0 }}>{cur.kicker}</p>

        <h1 className={`font-display ${cur.stamp ? 'wr-stamp' : 'wr-in'}`} style={{ '--d': cur.stamp ? '250ms' : '120ms', fontSize: cur.stamp ? 'clamp(40px, 12vw, 60px)' : 'clamp(44px, 14vw, 76px)', fontWeight: 700, lineHeight: 1.05, letterSpacing: '-0.02em', margin: '14px 0 12px', color: t.fg }}>
          {cur.count != null ? <><CountUp to={cur.count} reduced={reduced} />{cur.suffix ?? ''}</> : cur.text}
        </h1>

        <div className="wr-rule" aria-hidden style={{ '--d': '300ms', width: 40, height: 2, background: t.dark ? '#c9a84c' : t.accent, margin: '0 auto 16px', borderRadius: 1 }} />

        {cur.visual === 'streak' && <StreakDots n={w.longestStreak} t={t} />}
        {cur.visual === 'months' && <MonthBars data={w.byMonth} t={t} barW={14} gap={10} />}

        <p className="wr-in" style={{ '--d': cur.visual ? '1100ms' : '650ms', fontSize: 16, lineHeight: 1.55, color: t.sub, margin: 0 }}>{cur.sub}</p>

        {last && (
          <div className="wr-in" style={{ '--d': '900ms', marginTop: 28, display: 'grid', gap: 8, pointerEvents: 'auto' }}>
            <button className="btn btn-gold btn-lg w-full" onClick={download} disabled={saving}>
              <Download size={18} /> {saving ? 'Preparing…' : 'Download my card'}
            </button>
            {canShare && (
              <button className="btn btn-outline btn-lg w-full" style={{ color: t.fg, borderColor: 'rgba(247,245,240,0.35)' }} onClick={share} disabled={saving}>
                <Share2 size={18} /> Share
              </button>
            )}
            <button className="btn btn-ghost" style={{ color: t.fg }} onClick={() => { setW(null); setQuery(''); setLast4('') }}>Done</button>
          </div>
        )}
      </div>

      {/* accessible step buttons */}
      <div style={{ position: 'absolute', bottom: 22, left: 0, right: 0, display: 'flex', justifyContent: 'center', gap: 10, zIndex: 3 }}>
        <button aria-label="Previous" className="btn btn-outline" style={{ width: 48, padding: 0, color: t.fg, borderColor: t.track }} onClick={prev} disabled={i === 0}><ChevronLeft size={20} /></button>
        {!last && <button aria-label="Next" className="btn btn-gold" style={{ width: 48, padding: 0 }} onClick={next}><ChevronRight size={20} /></button>}
      </div>

      {/* Off-screen 9:16 share card (1080x1920), rendered by html2canvas */}
      <div style={{ position: 'fixed', left: -9999, top: 0 }} aria-hidden>
        <div ref={cardRef} style={{ width: 540, height: 960, padding: 48, boxSizing: 'border-box', background: '#1a3a2a', color: '#f7f5f0', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', fontFamily: 'system-ui, sans-serif', backgroundImage: crossPattern('rgba(201,168,76,0.10)'), backgroundSize: '72px 72px' }}>
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.12em', color: '#c9a84c' }}>{w.churchName}</div>
            <div style={{ fontFamily: 'Georgia, serif', fontSize: 46, fontWeight: 700, lineHeight: 1.08, letterSpacing: '-0.02em', marginTop: 14, color: '#f7f5f0' }}>{w.firstName}'s<br />{w.year} Wrapped</div>
            <div style={{ width: 48, height: 2, background: '#c9a84c', marginTop: 24 }} />
          </div>

          <div style={{ background: '#c9a84c', color: '#1a3a2a', borderRadius: 24, padding: '28px 28px 30px' }}>
            <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em' }}>Attendance personality</div>
            <div style={{ fontFamily: 'Georgia, serif', fontSize: 44, fontWeight: 700, lineHeight: 1.05, letterSpacing: '-0.02em', marginTop: 12, paddingBottom: 4 }}>{w.persona.title}</div>
            <div style={{ fontSize: 15, lineHeight: 1.45, marginTop: 18, opacity: 0.85 }}>{w.persona.blurb}</div>
          </div>

          {!w.welcome && <MonthBars data={w.byMonth} t={DARK} height={90} barW={22} gap={10} animate={false} labelSize={13} />}

          <div style={{ display: 'grid', gap: 14 }}>
            {cardStats(w).map(([n, label]) => (
              <div key={label} style={{ display: 'flex', alignItems: 'baseline', gap: 14 }}>
                <span style={{ fontFamily: 'Georgia, serif', fontSize: 52, fontWeight: 700, lineHeight: 1 }}>{n}</span>
                <span style={{ fontSize: 19, color: 'rgba(247,245,240,0.78)' }}>{label}</span>
              </div>
            ))}
          </div>

          <div style={{ fontFamily: 'Georgia, serif', fontSize: 22, fontWeight: 700, color: '#c9a84c' }}>ChurchTrakr</div>
        </div>
      </div>
    </main>
  )
}
