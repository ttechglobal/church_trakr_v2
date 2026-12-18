'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Award, Copy, Share2, Check, X, ChevronRight } from 'lucide-react'

// Show from mid-November to the end of January ("wrapped season").
function inSeason(d = new Date()) {
  const m = d.getMonth(), day = d.getDate()
  return (m === 10 && day >= 15) || m === 11 || m === 0
}

// In January we are still wrapping up last year.
function wrappedYear(d = new Date()) {
  return d.getMonth() === 0 ? d.getFullYear() - 1 : d.getFullYear()
}

/**
 * Dashboard action card. Same anatomy as the "Take Attendance" / "Assign Follow-ups"
 * cards (18px radius, 50px icon tile, Playfair title, 12px subtitle, pill on the right),
 * in the app's gold/ivory tone.
 */
export default function WrappedBanner({ churchName }) {
  const [state, setState]   = useState(null)   // { enabled, slug }
  const [hidden, setHidden] = useState(true)
  const [busy, setBusy]     = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError]   = useState('')
  const year = wrappedYear()
  const dismissKey = `ct_wrapped_dismissed_${year}`

  useEffect(() => {
    if (!inSeason()) return
    fetch('/api/wrapped/admin').then(r => r.ok ? r.json() : null).then(d => {
      if (!d) return
      setState(d)
      // Only the "turn it on" prompt can be dismissed; once live, the link stays handy.
      setHidden(!d.enabled && localStorage.getItem(dismissKey) === '1')
    }).catch(() => {})
  }, [dismissKey])

  if (!state || hidden) return null

  const url = state.slug ? `${window.location.origin}/wrapped/${state.slug}` : ''
  const message = `Your ${year} ${churchName || 'church'} Wrapped is ready! See your year in church and download your card: ${url}`

  async function turnOn() {
    setBusy(true); setError('')
    try {
      const res = await fetch('/api/wrapped/admin', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: true }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || 'Could not turn it on')
      setState(d)
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  async function copy() {
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000) }
    catch { setError('Could not copy. Open Settings → Wrapped to copy the link.') }
  }

  async function share() {
    if (navigator.share) {
      try { await navigator.share({ text: message }); return } catch (e) { if (e?.name === 'AbortError') return }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, '_blank', 'noopener')
  }

  function dismiss() { localStorage.setItem(dismissKey, '1'); setHidden(true) }

  const pill = { display: 'inline-flex', alignItems: 'center', gap: 5, height: 36, padding: '0 12px', borderRadius: 10, fontSize: 13, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer', border: 0, textDecoration: 'none', whiteSpace: 'nowrap' }

  return (
    <section aria-label={`${year} Wrapped`} style={{
      position: 'relative', marginBottom: '1.75rem', padding: '1.125rem 1.25rem',
      display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 14,
      background: 'linear-gradient(135deg,#fffdf6 0%,#faf3de 100%)', borderRadius: 18,
      border: '1.5px solid rgba(201,168,76,0.30)', boxShadow: '0 2px 12px rgba(201,168,76,0.10)',
    }}>
      <div style={{ width: 50, height: 50, borderRadius: 14, background: 'rgba(201,168,76,0.20)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <Award size={24} color="#7a5c12" strokeWidth={1.75} />
      </div>

      <div style={{ flex: '1 1 200px', minWidth: 0, paddingRight: state.enabled ? 0 : 22 }}>
        <p style={{ fontSize: 16, fontWeight: 700, color: '#1a3a2a', margin: '0 0 2px', fontFamily: 'var(--font-playfair),Georgia,serif' }}>
          {state.enabled ? `${year} Wrapped is live` : `Your ${year} Wrapped is ready`}
        </p>
        <p style={{ fontSize: 12, color: '#5b7062', margin: 0 }}>
          {state.enabled ? 'Share the link so members can see their year and download a card' : 'Let members see their year in church and download a card'}
        </p>
      </div>

      <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
        {state.enabled ? (
          <>
            <button onClick={copy} style={{ ...pill, background: '#c9a84c', color: '#1a3a2a' }}>
              {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copied' : 'Copy link'}
            </button>
            <button onClick={share} style={{ ...pill, background: 'rgba(26,58,42,0.06)', border: '1px solid rgba(26,58,42,0.14)', color: '#1a3a2a' }}>
              <Share2 size={14} /> Share
            </button>
            <Link href="/profile?tab=wrapped" aria-label="Manage Wrapped" style={{ ...pill, background: 'transparent', color: '#7a5c12', padding: '0 6px' }}>
              Manage <ChevronRight size={14} />
            </Link>
          </>
        ) : (
          <button onClick={turnOn} disabled={busy} style={{ ...pill, background: '#c9a84c', color: '#1a3a2a', opacity: busy ? 0.7 : 1 }}>
            {busy ? 'Turning on…' : 'Get link'} {!busy && <ChevronRight size={14} />}
          </button>
        )}
      </div>

      {!state.enabled && (
        <button onClick={dismiss} aria-label="Dismiss" style={{ position: 'absolute', top: 6, right: 6, width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'none', border: 0, color: '#5b7062', cursor: 'pointer' }}>
          <X size={14} />
        </button>
      )}
      {error && <p role="alert" style={{ flexBasis: '100%', margin: 0, fontSize: 12, color: '#b91c1c' }}>{error}</p>}
    </section>
  )
}
