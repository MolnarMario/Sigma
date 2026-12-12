-- ════════════════════════════════════════════════════════════════════
-- Sigma · Telefonul din profil e mereu în format internațional E.164.
--
-- „+” urmat de prefixul țării și număr, cel mult 15 cifre: +40722123456, +393471234567.
-- E formatul cerut de wa.me (fără „+”) și de autentificarea cu telefon din Supabase,
-- deci numărul poate deveni mai târziu și date de login. Părinții din străinătate
-- au pur și simplu alt prefix.
--
-- Un număr aparține unui singur profil: la login cu telefon (cod prin SMS/WhatsApp)
-- numărul trebuie să ducă la exact o persoană, iar notificările nu se dublează.
-- Notă pentru login: Supabase păstrează auth.users.phone fără „+” („40722123456”),
-- deci legarea se face cu  profiles.phone = '+' || auth.users.phone.
-- ════════════════════════════════════════════════════════════════════

-- rândurile vechi: scoatem spațiile, cratimele etc. și transformăm „07…” în „+407…”
update public.profiles set phone = nullif(regexp_replace(phone, '[^0-9+]', '', 'g'), '')
  where phone is not null;
update public.profiles set phone = '+40' || substr(phone, 2)
  where phone ~ '^0[1-9][0-9]{8}$';
update public.profiles set phone = '+' || substr(phone, 3)
  where phone ~ '^00[1-9]';

do $$
declare bad text;
begin
  select string_agg(full_name || ' (' || phone || ')', ', ') into bad
    from public.profiles where phone !~ '^\+[1-9][0-9]{7,14}$';
  if bad is not null then
    raise exception 'Corectați manual telefoanele care nu sunt în format +<prefix><număr>: %', bad;
  end if;
  select string_agg(phone, ', ') into bad
    from (select phone from public.profiles where phone is not null group by phone having count(*) > 1) d;
  if bad is not null then
    raise exception 'Același telefon apare la mai multe profiluri; lăsați-l doar la unul: %', bad;
  end if;
end $$;

alter table public.profiles drop constraint if exists profiles_phone_e164;
alter table public.profiles add  constraint profiles_phone_e164 check (phone ~ '^\+[1-9][0-9]{7,14}$');

alter table public.profiles drop constraint if exists profiles_phone_key;
alter table public.profiles add  constraint profiles_phone_key unique (phone);
