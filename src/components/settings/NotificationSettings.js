'use client'

import { useState, useEffect } from 'react'
import { usePWA } from '@/hooks/usePWA'
import { useNotificationPrefs } from '@/hooks/useNotifications'
import { ensurePushSubscription, syncTimezone, removePushSubscription, pushSupported, isPushOptedOut } from '@/lib/push'
import { Bell, BellOff, Smartphone, CheckCircle2 } from 'lucide-react'
import { useToast } from '@/components/ui/Toast'

const NOTIFICATION_TYPES = [
  {
    key:   'sundayMorning',
    label: 'Sunday morning reminder',
    desc:  '9:00 AM — take attendance (only if it hasn\'t been taken yet)',
  },
  {
    key:   'sundayAfternoon',
    label: 'Sunday afternoon nudge',
    desc:  '1:00 PM — attendance still not marked for today',
  },
  {
    key:   'sundayFollowUp',
    label: 'After-service follow-up',
    desc:  '2:00 PM — people who missed church today and haven\'t been reached',
  },
  {
    key:   'dailyFollowUp',
    label: 'Daily follow-up reminder',
    desc:  '3:00 PM, Monday–Saturday — as long as follow-ups are still pending',
  },
]

export default function NotificationSettings() {
  const { toast } = useToast()
  const { permission, requestPermission, installPrompt, promptInstall, isInstalled } = usePWA()
  const { prefs, toggle, loaded } = useNotificationPrefs()
  const [requesting, setRequesting] = useState(false)
  const [justEnabled, setJustEnabled] = useState(false)
  const [testing, setTesting] = useState(false)
  const [optedOut, setOptedOut] = useState(() => isPushOptedOut())

  async function handleEnable() {
    setRequesting(true)
    try {
      if (!pushSupported()) {
        toast('This browser does not support push notifications. On iPhone, add the app to your Home Screen first.', { type: 'error' })
        return
      }
      const result = await requestPermission()
      if (result !== 'granted') return
      const sub = await ensurePushSubscription({ force: true })
      if (!sub) {
        toast('Notifications are allowed, but this device could not be registered. Please try again.', { type: 'error' })
        return
      }
      syncTimezone()
      setOptedOut(false)
      setJustEnabled(true)
    } finally {
      setRequesting(false)
    }
  }

  async function handleDisable() {
    await removePushSubscription()
    setOptedOut(true)
    setJustEnabled(false)
    toast('Reminders turned off on this device.', { type: 'success' })
  }

  async function handleTest() {
    setTesting(true)
    try {
      const res  = await fetch('/api/notifications/test', { method: 'POST' })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) toast(data.error || 'Test failed.', { type: 'error' })
      else if (!data.devices) toast('No device is registered yet. Turn notifications off and on again.', { type: 'error' })
      else if (!data.sent) toast('Could not deliver to your device. Turn notifications off and on again.', { type: 'error' })
      else toast('Test sent — it should arrive in a few seconds.', { type: 'success' })
    } catch {
      toast('Test failed. Check your connection.', { type: 'error' })
    } finally {
      setTesting(false)
    }
  }

  async function handleToggle(key) {
    const ok = await toggle(key)
    if (!ok) toast('Could not save that change. Please try again.', { type: 'error' })
  }

  if (!loaded) return null

  const isGranted  = permission === 'granted'
  const active     = isGranted && !optedOut
  const isDenied   = permission === 'denied'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>

      {/* Install banner */}
      {!isInstalled && installPrompt && (
        <div style={{ background: 'linear-gradient(135deg,#1a3a2a,#2d5a42)', borderRadius: 16, padding: '1.125rem 1.25rem', display: 'flex', alignItems: 'flex-start', gap: 12 }}>
          <Smartphone size={20} color="#c9a84c" strokeWidth={1.75} style={{ flexShrink: 0, marginTop: 2 }} />
          <div style={{ flex: 1 }}>
            <p style={{ fontSize: 15, fontWeight: 700, color: '#e8d5a0', margin: '0 0 4px' }}>Install ChurchTrakr</p>
            <p style={{ fontSize: 13, color: 'rgba(232,213,160,0.65)', margin: '0 0 12px', lineHeight: 1.4 }}>
              Add to your home screen for a full app experience — works offline and loads instantly.
            </p>
            <button onClick={promptInstall} style={{ height: 36, padding: '0 1rem', borderRadius: 9, border: 'none', background: '#c9a84c', color: '#1a3a2a', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
              Add to Home Screen
            </button>
          </div>
        </div>
      )}

      {/* iOS install hint (no beforeinstallprompt on iOS) */}
      {!isInstalled && !installPrompt && /iPhone|iPad|iPod/.test(navigator?.userAgent ?? '') && (
        <div style={{ background: 'rgba(26,58,42,0.06)', border: '1px solid rgba(26,58,42,0.12)', borderRadius: 14, padding: '1rem 1.125rem' }}>
          <p style={{ fontSize: 14, fontWeight: 700, color: '#1a3a2a', margin: '0 0 4px', display: 'flex', alignItems: 'center', gap: 7 }}>
            <Smartphone size={15} strokeWidth={2} />
            Install on iPhone
          </p>
          <p style={{ fontSize: 13, color: '#5b7062', margin: 0, lineHeight: 1.5 }}>
            Tap the <strong>Share</strong> button in Safari, then <strong>"Add to Home Screen"</strong> to install ChurchTrakr as an app.
          </p>
        </div>
      )}

      {/* Notification permission card */}
      <div style={{ background: '#fff', border: '1px solid rgba(26,58,42,0.08)', borderRadius: 16, padding: '1.125rem 1.25rem', boxShadow: '0 1px 4px rgba(0,0,0,0.04)' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: active ? 0 : '1rem' }}>
          <div style={{
            width: 40, height: 40, borderRadius: 11, flexShrink: 0,
            background: active ? 'rgba(22,163,74,0.1)' : isDenied ? 'rgba(220,38,38,0.08)' : 'rgba(26,58,42,0.07)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            {active
              ? <Bell size={18} color="#16a34a" strokeWidth={1.75} />
              : <BellOff size={18} color={isDenied ? '#dc2626' : '#5b7062'} strokeWidth={1.75} />
            }
          </div>
          <div style={{ flex: 1 }}>
            <p style={{ fontSize: 15, fontWeight: 700, color: '#1a3a2a', margin: '0 0 3px' }}>
              {active ? 'Notifications enabled' : isDenied ? 'Notifications blocked' : 'Enable notifications'}
            </p>
            <p style={{ fontSize: 13, color: '#5b7062', margin: 0, lineHeight: 1.4 }}>
              {active
                ? 'You\'ll get reminders on this device, even when the app is closed'
                : isDenied
                  ? 'Go to browser settings to allow notifications for this site'
                  : 'Get reminders to take attendance and follow up on Sunday absentees'
              }
            </p>
          </div>
          {active && (
            <CheckCircle2 size={18} color="#16a34a" strokeWidth={2} style={{ flexShrink: 0 }} />
          )}
        </div>

        {!active && !isDenied && (
          <button onClick={handleEnable} disabled={requesting}
            style={{
              width: '100%', height: 44, borderRadius: 11, border: 'none',
              background: requesting ? '#e0dbd0' : '#1a3a2a',
              color: requesting ? '#5b7062' : '#e8d5a0',
              fontSize: 14, fontWeight: 700,
              cursor: requesting ? 'wait' : 'pointer',
            }}>
            {requesting ? 'Requesting permission…' : 'Enable notifications'}
          </button>
        )}

        {active && (
          <div style={{ display: 'flex', gap: 8, marginTop: '1rem' }}>
            <button onClick={handleTest} disabled={testing}
              style={{ flex: 1, height: 40, borderRadius: 10, border: 'none', background: '#1a3a2a', color: '#e8d5a0', fontSize: 13, fontWeight: 700, cursor: testing ? 'wait' : 'pointer' }}>
              {testing ? 'Sending…' : 'Send test notification'}
            </button>
            <button onClick={handleDisable}
              style={{ height: 40, padding: '0 1rem', borderRadius: 10, border: '1px solid rgba(26,58,42,0.15)', background: '#fff', color: '#5b7062', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
              Turn off
            </button>
          </div>
        )}

        {justEnabled && (
          <p style={{ fontSize: 13, color: '#16a34a', fontWeight: 600, marginTop: 10, textAlign: 'center' }}>
            ✓ Notifications enabled on this device
          </p>
        )}
      </div>

      {/* Per-type toggles — only show when granted */}
      {active && (
        <div style={{ background: '#fff', border: '1px solid rgba(26,58,42,0.08)', borderRadius: 16, padding: '1.125rem 1.25rem', boxShadow: '0 1px 4px rgba(0,0,0,0.04)' }}>
          <h3 style={{ fontFamily: 'var(--font-playfair),Georgia,serif', fontSize: 16, fontWeight: 700, color: '#1a3a2a', margin: '0 0 1rem', letterSpacing: '-0.02em' }}>
            Notification types
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
            {NOTIFICATION_TYPES.map((n, i) => (
              <div key={n.key} style={{
                display: 'flex', alignItems: 'flex-start', gap: 12,
                padding: '0.75rem 0',
                borderBottom: i < NOTIFICATION_TYPES.length - 1 ? '1px solid rgba(26,58,42,0.06)' : 'none',
              }}>
                <div style={{ flex: 1 }}>
                  <p style={{ fontSize: 14, fontWeight: 600, color: '#1a3a2a', margin: '0 0 2px' }}>{n.label}</p>
                  <p style={{ fontSize: 12, color: '#5b7062', margin: 0, lineHeight: 1.4 }}>{n.desc}</p>
                </div>
                {/* Toggle switch */}
                <button onClick={() => handleToggle(n.key)} role="switch" aria-checked={!!prefs[n.key]} aria-label={n.label} style={{
                  width: 44, height: 26, borderRadius: 13, border: 'none',
                  background: prefs[n.key] ? '#1a3a2a' : '#d1d5db',
                  cursor: 'pointer', padding: 3, flexShrink: 0,
                  display: 'flex', alignItems: 'center',
                  justifyContent: prefs[n.key] ? 'flex-end' : 'flex-start',
                  transition: 'background 0.2s',
                }}>
                  <div style={{ width: 20, height: 20, borderRadius: '50%', background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,0.2)' }} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
      {/* ── Permanent Install App section ── */}
      <div style={{ background: '#fff', border: '1px solid rgba(26,58,42,0.08)', borderRadius: 16, padding: '1.125rem 1.25rem', boxShadow: '0 1px 4px rgba(0,0,0,0.04)' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
          <div style={{ width: 40, height: 40, borderRadius: 11, flexShrink: 0, background: 'rgba(26,58,42,0.07)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Smartphone size={18} color="#1a3a2a" strokeWidth={1.75} />
          </div>
          <div style={{ flex: 1 }}>
            <p style={{ fontSize: 15, fontWeight: 700, color: '#1a3a2a', margin: '0 0 3px' }}>
              {isInstalled ? 'App installed ✓' : 'Install this app'}
            </p>
            <p style={{ fontSize: 13, color: '#5b7062', margin: '0 0 12px', lineHeight: 1.4 }}>
              {isInstalled
                ? 'ChurchTrakr is installed on this device.'
                : 'Add to your home screen for faster access and offline support.'
              }
            </p>
            {!isInstalled && (
              installPrompt
                ? <button onClick={promptInstall} style={{ height: 36, padding: '0 1rem', borderRadius: 9, border: 'none', background: '#1a3a2a', color: '#e8d5a0', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
                    Install App
                  </button>
                : /iPhone|iPad|iPod/.test(navigator?.userAgent ?? '')
                  ? <p style={{ fontSize: 12, color: '#5b7062', background: 'rgba(26,58,42,0.04)', padding: '0.625rem 0.75rem', borderRadius: 9, margin: 0, lineHeight: 1.5 }}>
                      Tap the <strong>Share</strong> button in Safari, then <strong>"Add to Home Screen"</strong>
                    </p>
                  : <p style={{ fontSize: 12, color: '#5b7062', margin: 0 }}>
                      Open this app in Chrome on Android to install it.
                    </p>
            )}
          </div>
        </div>
      </div>

    </div>
  )
}
