-- Attendance Wrapped: one public link per church, members look themselves up.
ALTER TABLE public.churches
  ADD COLUMN IF NOT EXISTS wrapped_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS wrapped_slug    text;

CREATE UNIQUE INDEX IF NOT EXISTS churches_wrapped_slug_key
  ON public.churches (wrapped_slug) WHERE wrapped_slug IS NOT NULL;

-- Admin can hide specific members (sensitive cases) from Wrapped.
ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS wrapped_excluded boolean NOT NULL DEFAULT false;

-- Lookup attempts, for rate limiting. Server-only.
CREATE TABLE IF NOT EXISTS public.wrapped_attempts (
  id         bigserial   PRIMARY KEY,
  church_id  uuid        NOT NULL REFERENCES public.churches(id) ON DELETE CASCADE,
  ip_hash    text        NOT NULL,
  ok         boolean     NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS wrapped_attempts_ip_idx
  ON public.wrapped_attempts (ip_hash, created_at DESC);
ALTER TABLE public.wrapped_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wrapped_attempts FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.wrapped_attempts TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.wrapped_attempts_id_seq TO service_role;
