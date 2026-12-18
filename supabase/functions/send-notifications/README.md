# send-notifications — one-time setup

Reminders are scheduled **inside Supabase**: `pg_cron` (every 15 min) → `claim_due_notifications()` →
this Edge Function → Web Push. Nothing runs on the Next.js host.

1. **Pick a secret** (any long random string) and set it in both places:

   ```powershell
   supabase secrets set NOTIFY_CRON_SECRET=<secret> VAPID_PUBLIC_KEY=<NEXT_PUBLIC_VAPID_PUBLIC_KEY> VAPID_PRIVATE_KEY=<VAPID_PRIVATE_KEY> VAPID_SUBJECT=mailto:<your support email> --project-ref zmttwokzyevdjatllknr
   ```
   ```sql
   -- SQL editor: lets pg_cron send the secret
   select vault.create_secret('<secret>', 'notify_cron_secret');
   ```
   Also add `NOTIFY_CRON_SECRET=<secret>` to the Next.js environment (used by the "Send test" button).

2. **Deploy the function** (JWT check is off; it authenticates with the shared secret):

   ```powershell
   supabase functions deploy send-notifications --no-verify-jwt --project-ref zmttwokzyevdjatllknr
   ```

3. **Apply** `supabase/migrations/20261121_notifications.sql` (SQL editor or `supabase db push`).

4. Verify: Settings → Notifications → *Send test notification*, or check
   `select * from cron.job_run_details order by start_time desc limit 5;`
