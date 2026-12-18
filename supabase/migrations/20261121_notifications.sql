-- Notifications: scheduled reminders sent from Supabase (pg_cron -> pg_net -> Edge Function -> Web Push).
--
--   pg_cron (every 15 min) ── claim_due_notifications() decides WHO is due and writes the in-app inbox rows
--        │                                              (idempotent: one row per church / reminder / local day)
--        └─ pg_net POST ─> Edge Function `send-notifications` ── Web Push to each device in push_subscriptions
--
-- BEFORE this runs, set the shared secret once (see supabase/functions/send-notifications/README.md):
--   select vault.create_secret('<random string>', 'notify_cron_secret');
-- The same string must be set as the Edge Function secret NOTIFY_CRON_SECRET.

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

-- ── Church-level settings ────────────────────────────────────────────────────
-- Reminders fire in the church's local time. Defaults to Nigeria; the app updates it from the
-- device's timezone when notifications are enabled.
ALTER TABLE public.churches ADD COLUMN IF NOT EXISTS timezone           text  NOT NULL DEFAULT 'Africa/Lagos';
ALTER TABLE public.churches ADD COLUMN IF NOT EXISTS notification_prefs jsonb NOT NULL DEFAULT '{}'::jsonb;

-- ── Devices that can receive push ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  church_id     uuid        NOT NULL REFERENCES public.churches(id) ON DELETE CASCADE,
  user_id       uuid,
  endpoint      text        NOT NULL UNIQUE,
  p256dh        text        NOT NULL,
  auth          text        NOT NULL,
  user_agent    text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS push_subscriptions_church_idx ON public.push_subscriptions (church_id);

-- ── Server-side inbox (also the dedupe log for scheduled reminders) ──────────
CREATE TABLE IF NOT EXISTS public.notifications (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  church_id   uuid        NOT NULL REFERENCES public.churches(id) ON DELETE CASCADE,
  kind        text        NOT NULL,
  title       text        NOT NULL,
  body        text        NOT NULL,
  url         text        NOT NULL DEFAULT '/dashboard',
  dedupe_key  text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  read_at     timestamptz,
  UNIQUE (church_id, dedupe_key)            -- NULL keys (ad-hoc / test sends) never collide
);
CREATE INDEX IF NOT EXISTS notifications_church_created_idx ON public.notifications (church_id, created_at DESC);

-- Server-only tables: all access goes through API routes / the Edge Function (service role).
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications      ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_subscriptions, public.notifications FROM PUBLIC, anon, authenticated;
GRANT  ALL ON public.push_subscriptions, public.notifications TO service_role;

-- Carry over devices saved by the old jsonb column (kept in place, no longer written).
INSERT INTO public.push_subscriptions (church_id, user_id, endpoint, p256dh, auth)
SELECT c.id,
       NULLIF(s->>'userId', '')::uuid,
       s->>'endpoint', s->'keys'->>'p256dh', s->'keys'->>'auth'
FROM public.churches c,
     jsonb_array_elements(CASE WHEN jsonb_typeof(c.push_subscriptions) = 'array' THEN c.push_subscriptions ELSE '[]'::jsonb END) s
WHERE s->>'endpoint' IS NOT NULL AND s->'keys'->>'p256dh' IS NOT NULL AND s->'keys'->>'auth' IS NOT NULL
ON CONFLICT (endpoint) DO NOTHING;

-- ── Which reminders are due right now? ───────────────────────────────────────
-- Reminders (church local time):
--   sunday_morning    Sun 09:00  no attendance taken yet today        -> "take attendance"
--   sunday_afternoon  Sun 13:00  still no attendance today            -> "have you taken attendance?"
--   sunday_followup   Sun 14:00  attendance taken, people unreached   -> "follow up on those who missed"
--   daily_followup    Mon–Sat 15:00  people from the last service still unreached
-- Each fires in the first cron tick of its window (a late tick still catches it) and at most once per
-- church per local day, because the insert below is ON CONFLICT DO NOTHING on (church_id, dedupe_key).
-- "Pending" matches the in-app badge: absentees of the latest real session not yet marked reached.
-- Returns ONLY the rows it newly created, i.e. exactly what the Edge Function should push.
CREATE OR REPLACE FUNCTION public.claim_due_notifications(p_now timestamptz DEFAULT now())
RETURNS TABLE (id uuid, church_id uuid, kind text, title text, body text, url text)
LANGUAGE sql
SET search_path = public
AS $$
  WITH ch AS (
    SELECT c.id AS church_id, c.notification_prefs AS prefs,
           (p_now AT TIME ZONE z.name)                                AS lt,
           ((p_now AT TIME ZONE z.name))::date                        AS ldate,
           extract(dow  FROM (p_now AT TIME ZONE z.name))::int        AS dow,
           extract(hour FROM (p_now AT TIME ZONE z.name))::int        AS hr
    FROM churches c
    JOIN pg_timezone_names z ON z.name = c.timezone          -- unknown timezones are skipped, never fatal
    WHERE EXISTS (SELECT 1 FROM members m WHERE m.church_id = c.id)
  ),
  due AS (
    SELECT ch.*, k.kind
    FROM ch
    CROSS JOIN LATERAL (VALUES ('sunday_morning'), ('sunday_afternoon'), ('sunday_followup'), ('daily_followup')) k(kind)
    WHERE (k.kind = 'sunday_morning'   AND dow = 0 AND hr IN (9, 10)  AND COALESCE((prefs->>'sundayMorning')::boolean,   true))
       OR (k.kind = 'sunday_afternoon' AND dow = 0 AND hr = 13        AND COALESCE((prefs->>'sundayAfternoon')::boolean, true))
       OR (k.kind = 'sunday_followup'  AND dow = 0 AND hr IN (14, 15) AND COALESCE((prefs->>'sundayFollowUp')::boolean,  true))
       OR (k.kind = 'daily_followup'   AND dow <> 0 AND hr IN (15, 16) AND COALESCE((prefs->>'dailyFollowUp')::boolean,  true))
  ),
  st AS (
    SELECT due.*,
           EXISTS (SELECT 1 FROM attendance_sessions s
                   WHERE s.church_id = due.church_id AND s.date = due.ldate
                     AND EXISTS (SELECT 1 FROM attendance_records r WHERE r.session_id = s.id AND r.member_id IS NOT NULL)
           ) AS taken,
           (SELECT count(*) FROM attendance_records r
             WHERE r.session_id = (
                     SELECT s.id FROM attendance_sessions s
                     WHERE s.church_id = due.church_id
                       AND EXISTS (SELECT 1 FROM attendance_records x WHERE x.session_id = s.id AND x.member_id IS NOT NULL)
                     ORDER BY s.date DESC, s.id LIMIT 1)
               AND r.member_id IS NOT NULL
               AND COALESCE(r.present, false) = false
               AND NOT EXISTS (
                     SELECT 1 FROM follow_up_entries f
                     WHERE f.church_id = due.church_id AND f.kind = 'absentee'
                       AND f.key = r.session_id::text || '_' || r.member_id::text
                       AND f.data->>'reached' = 'true')
           )::int AS pending
    FROM due
  ),
  msg AS (
    SELECT church_id, kind, ldate,
      CASE kind
        WHEN 'sunday_morning'   THEN 'Time to take attendance 📋'
        WHEN 'sunday_afternoon' THEN 'Have you taken attendance? 🙏'
        ELSE pending || CASE WHEN pending = 1 THEN ' person needs' ELSE ' people need' END || ' follow-up 🙏'
      END AS title,
      CASE kind
        WHEN 'sunday_morning'   THEN 'It''s service day. Mark who''s present before the day gets busy.'
        WHEN 'sunday_afternoon' THEN 'No attendance has been recorded for today yet. Tap to mark who came.'
        WHEN 'sunday_followup'  THEN 'They weren''t at church today. Reach out and let them know they were missed.'
        ELSE 'Members from the last service are still waiting to hear from you. Mark each one once you''ve reached them.'
      END AS body,
      CASE WHEN kind IN ('sunday_morning', 'sunday_afternoon') THEN '/attendance' ELSE '/absentees' END AS url
    FROM st
    WHERE (kind IN ('sunday_morning', 'sunday_afternoon') AND NOT taken)
       OR (kind IN ('sunday_followup', 'daily_followup') AND (kind = 'daily_followup' OR taken) AND pending > 0)
  ),
  ins AS (
    INSERT INTO notifications (church_id, kind, title, body, url, dedupe_key)
    SELECT church_id, kind, title, body, url, kind || ':' || ldate FROM msg
    ON CONFLICT (church_id, dedupe_key) DO NOTHING
    RETURNING notifications.id, notifications.church_id, notifications.kind,
              notifications.title, notifications.body, notifications.url
  )
  SELECT ins.id, ins.church_id, ins.kind, ins.title, ins.body, ins.url FROM ins;
$$;

REVOKE ALL ON FUNCTION public.claim_due_notifications(timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_due_notifications(timestamptz) TO service_role;

-- ── Schedules ────────────────────────────────────────────────────────────────
-- Every 15 minutes: ask the Edge Function to claim + push whatever is due.
-- The function URL is this project's; the secret comes from Vault (see header).
DO $$
BEGIN
  PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname IN ('send-notifications', 'prune-notifications');
END $$;

SELECT cron.schedule(
  'send-notifications',
  '*/15 * * * *',
  $job$
    SELECT net.http_post(
      url     := 'https://zmttwokzyevdjatllknr.supabase.co/functions/v1/send-notifications',
      headers := jsonb_build_object(
        'Content-Type',   'application/json',
        'x-cron-secret',  (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'notify_cron_secret' LIMIT 1)
      ),
      body    := '{}'::jsonb,
      timeout_milliseconds := 20000
    );
  $job$
);

-- Daily housekeeping: keep 60 days of inbox history.
SELECT cron.schedule(
  'prune-notifications',
  '30 3 * * *',
  $job$ DELETE FROM public.notifications WHERE created_at < now() - interval '60 days'; $job$
);
