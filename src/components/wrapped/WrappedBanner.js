'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Sparkles, Copy, Share2, Check, X } from 'lucide-react'

// Show from mid-November to the end of January ("wrapped season").
function inSeason(d = new Date()) {
  const m = d.getMonth(), day = d.getDate()
  return (m === 10 && day >= 15) || m === 11 || m === 0
}

// The wrapped year: in January we are still wrapping up last year.
function wrappedYear(d = new Date()) {
  return d.getMonth() === 0 ? d.getFullYear() - 1 : d.getFullYear()
}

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
  const message = `🎉 Your ${year} ${churchName || 'church'} Wrapped is ready! See your year in church and download your card: ${url}`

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

  const btn = { display: 'inline-flex', alignItems: 'center', gap: 6, height: 38, padding: '0 14px', borderRadius: 10, fontSize: 13, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer', border: 0 }

  return (
    <section aria-label={`${year} Wrapped`} style={{
      position: 'relative', marginBottom: '1.25rem', padding: '16px 16px 14px', borderRadius: 16, color: '#fff',
      background: 'linear-gradient(135deg,#1a3a2a 0%,#2d5a42 55%,#9a7a2a 100%)',
      boxShadow: '0 6px 20px rgba(26,58,42,0.18)',
    }}>
      {!state.enabled && (
        <button onClick={dismiss} aria-label="Dismiss" style={{ position: 'absolute', top: 10, right: 10, background: 'none', border: 0, color: 'rgba(255,255,255,.7)', cursor: 'pointer' }}>
          <X size={16} />
        </button>
      )}
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
        <div style={{ width: 38, height: 38, borderRadius: 12, background: 'rgba(255,255,255,.14)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <Sparkles size={18} color="#e8d5a0" />
        </div>
        <div style={{ flex: 1, minWidth: 0, paddingRight: state.enabled ? 0 : 18 }}>
          <p style={{ margin: 0, fontFamily: 'var(--font-playfair),Georgia,serif', fontSize: 18, fontWeight: 700, lineHeight: 1.25 }}>
            {state.enabled ? `Your ${year} Wrapped is live` : `Your ${year} Church Wrapped has landed`}
          </p>
          <p style={{ margin: '4px 0 0', fontSize: 13, opacity: .85, lineHeight: 1.4 }}>
            {state.enabled
              ? 'Share this link. Members enter their phone number to see their year and download a card.'
              : 'Let your members see their year in church and download a card to share, like Spotify Wrapped.'}
          </p>
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
        {state.enabled ? (
          <>
            <button onClick={copy} style={{ ...btn, background: '#c9a84c', color: '#1a3a2a' }}>
              {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copied!' : 'Copy link'}
            </button>
            <button onClick={share} style={{ ...btn, background: 'rgba(255,255,255,.16)', color: '#fff' }}>
              <Share2 size={14} /> Share
            </button>
            <Link href="/profile?tab=wrapped" style={{ ...btn, background: 'transparent', color: '#e8d5a0', textDecoration: 'none' }}>Manage</Link>
          </>
        ) : (
          <button onClick={turnOn} disabled={busy} style={{ ...btn, background: '#c9a84c', color: '#1a3a2a', opacity: busy ? .7 : 1 }}>
            {busy ? 'Turning on…' : 'Turn on & get link'}
          </button>
        )}
      </div>
      {error && <p role="alert" style={{ margin: '8px 0 0', fontSize: 12, color: '#fecaca' }}>{error}</p>}
    </section>
  )
}
