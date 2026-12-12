-- ════════════════════════════════════════════════════════════════════
-- Sigma · Încercări greșite de login cu telefonul
-- api/account.ts face login-ul cu telefon pe server, deci Supabase Auth vede IP-ul serverului,
-- nu al celui care încearcă. Limita pe număr de telefon (5 greșeli în 15 minute) o ținem aici.
-- Doar serverul (cheia secretă, care ocolește RLS) scrie și citește tabelul.
-- ════════════════════════════════════════════════════════════════════
create table public.login_attempts (
  phone  text not null,
  at     timestamptz not null default now()
);
create index on public.login_attempts (phone, at);

alter table public.login_attempts enable row level security;
-- fără politici: nimeni din browser (anon / authenticated) nu îl vede
revoke all on public.login_attempts from anon, authenticated;
