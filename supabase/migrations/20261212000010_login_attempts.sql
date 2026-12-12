-- ════════════════════════════════════════════════════════════════════
-- Sigma · Încercări greșite de login cu telefonul
-- api/account.ts face login-ul cu telefon pe server, deci Supabase Auth vede IP-ul serverului,
-- nu al celui care încearcă. Limita pe număr de telefon (5 încercări în 15 minute) o ținem aici.
-- Doar serverul (cheia secretă, care ocolește RLS) scrie și citește tabelul.
-- ════════════════════════════════════════════════════════════════════
create table public.login_attempts (
  phone  text not null,
  at     timestamptz not null default now()
);
create index on public.login_attempts (phone, at);
create index on public.login_attempts (at);

alter table public.login_attempts enable row level security;
-- fără politici: nimeni din browser (anon / authenticated) nu îl vede
revoke all on public.login_attempts from anon, authenticated;

-- Verificarea și rezervarea încercării sunt o singură operație, blocată pe număr, ca cererile
-- trimise în paralel să nu treacă toate de limită. Întoarce false când limita e atinsă.
-- Serverul șterge încercările numărului după un login reușit.
create function public.claim_login_attempt(p_phone text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('login_attempts:' || p_phone));
  -- curățăm expiratele pentru toate numerele, ca tabelul să nu crească la nesfârșit
  delete from public.login_attempts where at < now() - interval '15 minutes';
  if (select count(*) from public.login_attempts where phone = p_phone) >= 5 then
    return false;
  end if;
  insert into public.login_attempts (phone) values (p_phone);
  return true;
end $$;
revoke all on function public.claim_login_attempt(text) from public, anon, authenticated;
grant execute on function public.claim_login_attempt(text) to service_role;
