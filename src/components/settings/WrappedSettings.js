'use client'

import { useEffect, useState } from 'react'
import { Copy, ExternalLink, X } from 'lucide-react'

export default function WrappedSettings() {
  const [data, setData]       = useState(null)
  const [msg, setMsg]         = useState('')
  const [q, setQ]             = useState('')
  const [results, setResults] = useState([])
  const [busy, setBusy]       = useState(false)

  useEffect(() => {
    fetch('/api/wrapped/admin').then(r => r.json()).then(setData).catch(() => setMsg('Could not load'))
  }, [])

  useEffect(() => {
    if (q.trim().length < 2) { setResults([]); return }
    const t = setTimeout(() => {
      fetch(`/api/wrapped/admin?q=${encodeURIComponent(q.trim())}`).then(r => r.json()).then(d => setResults(d.results ?? [])).catch(() => {})
    }, 250)
    return () => clearTimeout(t)
  }, [q])

  async function patch(body) {
    setBusy(true); setMsg('')
    try {
      const res = await fetch('/api/wrapped/admin', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || 'Save failed')
      setData(d)
    } catch (e) { setMsg(e.message) } finally { setBusy(false) }
  }

  if (!data) return <div className="card text-sm text-mist">{msg || 'Loading…'}</div>

  const url = data.slug && typeof window !== 'undefined' ? `${window.location.origin}/wrapped/${data.slug}` : ''
  const year = new Date().getFullYear()

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="card space-y-3">
        <h2 className="font-display text-lg font-semibold text-forest">{year} Wrapped</h2>
        <p className="text-sm text-mist">
          One link for your whole church. Members type their phone number (or name plus the last 4 digits of their number)
          and see their own year, then download a card to share. Nobody can browse other people's attendance.
        </p>
        <div className="flex items-center justify-between gap-3">
          <span className={data.enabled ? 'badge badge-green' : 'badge badge-muted'}>{data.enabled ? 'Link is on' : 'Link is off'}</span>
          <button className={data.enabled ? 'btn btn-outline btn-sm' : 'btn btn-primary btn-sm'} disabled={busy}
            onClick={() => patch({ enabled: !data.enabled })}>
            {data.enabled ? 'Turn off' : 'Turn on'}
          </button>
        </div>

        {data.slug && (
          <div className="space-y-2">
            <input className="input text-sm" readOnly value={url} onFocus={e => e.target.select()} aria-label="Wrapped link" />
            <div className="flex gap-2">
              <button className="btn btn-outline btn-sm gap-2" onClick={() => { navigator.clipboard?.writeText(url); setMsg('Link copied') }}><Copy size={14} /> Copy link</button>
              <a className="btn btn-outline btn-sm gap-2" href={url} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Preview</a>
            </div>
            {!data.enabled && <p className="text-xs text-mist">The link shows "not active" to members until you switch it on.</p>}
          </div>
        )}
        {msg && <p className="text-sm text-forest" role="status">{msg}</p>}
      </div>

      <div className="card space-y-3">
        <h3 className="font-semibold text-forest">Hide specific people</h3>
        <p className="text-sm text-mist">Anyone you add here can't look themselves up. Use this for sensitive cases.</p>
        <input className="input text-sm" placeholder="Search a member by name" value={q} onChange={e => setQ(e.target.value)} />
        {results.filter(r => !r.wrapped_excluded).map(r => (
          <div key={r.id} className="flex items-center justify-between text-sm">
            <span>{r.name}</span>
            <button className="btn btn-outline btn-sm" disabled={busy} onClick={() => { patch({ exclude: { add: [r.id] } }); setQ('') }}>Hide</button>
          </div>
        ))}
        {data.excluded.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {data.excluded.map(m => (
              <span key={m.id} className="badge-gold inline-flex items-center gap-1">
                {m.name}
                <button aria-label={`Allow ${m.name} again`} onClick={() => patch({ exclude: { remove: [m.id] } })}><X size={12} /></button>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
