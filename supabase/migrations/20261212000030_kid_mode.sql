-- ════════════════════════════════════════════════════════════════════
-- Sigma · Modul copil
-- Părintele îi dă telefonul copilului în „modul copil”: copilul vede doar fișele lui și le poate
-- rezolva și trimite. Ieșirea cere un PIN de 6 cifre, primit pe WhatsApp odată cu datele contului.
--
-- PIN-ul se păstrează doar ca hash cu sare (sha256), într-un tabel pe care browserul nu îl vede.
-- Îl setează doar serverul (api/account.ts, cu cheia secretă), la crearea contului și la
-- „Resetează parola”. Verificarea e o funcție, cu limită: 5 PIN-uri greșite în 15 minute pe cont.
-- ════════════════════════════════════════════════════════════════════
create table public.kid_pins (
  profile_id  uuid primary key references public.profiles (id) on delete cascade,
  salt        text not null,
  hash        text not null,
  updated_at  timestamptz not null default now()
);
alter table public.kid_pins enable row level security;
-- fără politici: nimeni din browser (anon / authenticated) nu citește hash-ul
revoke all on public.kid_pins from anon, authenticated;

create table public.kid_pin_attempts (
  profile_id  uuid not null references public.profiles (id) on delete cascade,
  at          timestamptz not null default now()
);
create index on public.kid_pin_attempts (profile_id, at);
alter table public.kid_pin_attempts enable row level security;
revoke all on public.kid_pin_attempts from anon, authenticated;

create function public.kid_pin_hash(p_salt text, p_pin text) returns text
language sql immutable set search_path = public as $$
  select encode(sha256(convert_to(p_salt || ':' || p_pin, 'UTF8')), 'hex')
$$;
revoke all on function public.kid_pin_hash(text, text) from public, anon, authenticated;

-- Doar serverul: setează (sau înlocuiește) PIN-ul unui părinte și uită încercările greșite vechi.
create function public.set_kid_pin(p_profile uuid, p_pin text) returns void
language plpgsql security definer set search_path = public as $$
declare v_salt text := gen_random_uuid()::text;
begin
  if p_pin is null or p_pin !~ '^[0-9]{6}$' then
    raise exception 'PIN-ul trebuie să aibă exact 6 cifre.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles where id = p_profile and role = 'parinte') then
    raise exception 'Doar părinții au PIN pentru modul copil.' using errcode = '22023';
  end if;
  insert into public.kid_pins (profile_id, salt, hash)
  values (p_profile, v_salt, public.kid_pin_hash(v_salt, p_pin))
  on conflict (profile_id) do update set salt = excluded.salt, hash = excluded.hash, updated_at = now();
  delete from public.kid_pin_attempts where profile_id = p_profile;
end $$;
revoke all on function public.set_kid_pin(uuid, text) from public, anon, authenticated;
grant execute on function public.set_kid_pin(uuid, text) to service_role;

-- Părintele logat: are PIN? (fără PIN nu poate porni modul copil, altfel n-ar mai putea ieși)
create function public.kid_mode_available() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.kid_pins where profile_id = public.me())
$$;
revoke all on function public.kid_mode_available() from public, anon;
grant execute on function public.kid_mode_available() to authenticated;

-- Părintele logat: verifică PIN-ul de ieșire.
--   { ok: true }                                 PIN corect
--   { ok: false, attempts_left: n }              PIN greșit
--   { ok: false, locked: true, retry_minutes: n } prea multe încercări
--   { ok: false, no_pin: true }                  contul nu are PIN
-- Încercarea greșită rămâne salvată (funcția nu aruncă eroare, deci tranzacția se confirmă).
create function public.kid_mode_exit(p_pin text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_me    uuid := public.me();
  v_pin   public.kid_pins;
  v_count int;
  v_first timestamptz;
begin
  if v_me is null or (select role from public.profiles where id = v_me) <> 'parinte' then
    raise exception 'Doar părinții pot ieși din modul copil.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('kid_pin:' || v_me));
  delete from public.kid_pin_attempts where at < now() - interval '15 minutes';
  select count(*), min(at) into v_count, v_first from public.kid_pin_attempts where profile_id = v_me;
  if v_count >= 5 then
    return jsonb_build_object('ok', false, 'locked', true,
      'retry_minutes', greatest(1, ceil(extract(epoch from v_first + interval '15 minutes' - now()) / 60)::int));
  end if;
  select * into v_pin from public.kid_pins where profile_id = v_me;
  if not found then
    return jsonb_build_object('ok', false, 'no_pin', true);
  end if;
  if p_pin ~ '^[0-9]{6}$' and public.kid_pin_hash(v_pin.salt, p_pin) = v_pin.hash then
    delete from public.kid_pin_attempts where profile_id = v_me;
    return jsonb_build_object('ok', true);
  end if;
  insert into public.kid_pin_attempts (profile_id) values (v_me);
  return jsonb_build_object('ok', false, 'attempts_left', 4 - v_count);
end $$;
revoke all on function public.kid_mode_exit(text) from public, anon;
grant execute on function public.kid_mode_exit(text) to authenticated;
