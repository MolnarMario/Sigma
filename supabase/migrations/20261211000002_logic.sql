-- ════════════════════════════════════════════════════════════════════
-- Sigma · 0002 · Logică: funcții ajutătoare, legare conturi, consum abonamente, notificări
-- ════════════════════════════════════════════════════════════════════

-- ── Cine sunt eu? (folosite și de politicile RLS din 0003) ───────────
-- security definer → citesc `profiles` fără să declanșeze RLS (evită recursivitatea).

create or replace function public.me() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.profiles where user_id = auth.uid()
$$;

create or replace function public.my_role() returns public.user_role
language sql stable security definer set search_path = public as $$
  select role from public.profiles where user_id = auth.uid()
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'admin' from public.profiles where user_id = auth.uid()), false)
$$;

create or replace function public.teaches_group(p_group uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.groups where id = p_group and teacher_id = public.me())
$$;

create or replace function public.teaches_child(p_child uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.group_members gm
    join public.groups g on g.id = gm.group_id
    where gm.child_id = p_child and g.teacher_id = public.me()
  )
$$;

create or replace function public.is_parent_of(p_child uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.child_parents where child_id = p_child and parent_id = public.me())
$$;

create or replace function public.is_parent_in_group(p_group uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.group_members gm
    join public.child_parents cp on cp.child_id = gm.child_id
    where gm.group_id = p_group and cp.parent_id = public.me()
  )
$$;

create or replace function public.can_see_event(p_event uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from public.event_groups eg
    where eg.event_id = p_event
      and (public.teaches_group(eg.group_id) or public.is_parent_in_group(eg.group_id))
  )
$$;

create or replace function public.child_invited(p_event uuid, p_child uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.event_groups eg
    join public.group_members gm on gm.group_id = eg.group_id
    where eg.event_id = p_event and gm.child_id = p_child
  )
$$;

-- Profesorul poate marca prezența doar pentru copiii din grupa ședinței, la grupele lui.
create or replace function public.can_mark_attendance(p_session uuid, p_child uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.sessions s
    join public.groups g on g.id = s.group_id
    join public.group_members gm on gm.group_id = s.group_id and gm.child_id = p_child
    where s.id = p_session and g.teacher_id = public.me()
  )
$$;

-- ── Completare automată „cine a făcut asta” ──────────────────────────
alter table public.sessions    alter column created_by  set default public.me();
alter table public.feedback    alter column author_id   set default public.me();
alter table public.events      alter column created_by  set default public.me();
alter table public.worksheets  alter column author_id   set default public.me();
alter table public.assignments alter column assigned_by set default public.me();

-- ── Profiluri: normalizare email, legare cont, protecție rol ─────────
create or replace function public.profiles_before_write() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.email := lower(trim(new.email));

  if tg_op = 'INSERT' then
    -- dacă persoana și-a făcut deja cont cu acest email, îl legăm imediat
    if new.user_id is null then
      select id into new.user_id from auth.users where lower(email) = new.email;
    end if;
  elsif auth.uid() is not null and not public.is_admin() then
    if new.role <> old.role or new.email <> old.email or new.user_id is distinct from old.user_id then
      raise exception 'Doar adminul poate modifica rolul, emailul sau contul asociat.';
    end if;
  end if;
  return new;
end $$;

create trigger profiles_before_write
before insert or update on public.profiles
for each row execute function public.profiles_before_write();

-- La crearea unui cont (sign up / magic link), îl legăm de profilul creat de admin.
-- Emailurile necunoscute rămân fără profil → aplicația le arată „cont neasociat”.
create or replace function public.handle_new_auth_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.profiles set user_id = new.id
  where email = lower(new.email) and user_id is null;
  return new;
end $$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_auth_user();

-- ── Notificări ───────────────────────────────────────────────────────
-- Trimite (în outbox) un mesaj fiecărui părinte al copilului.
create or replace function public.notify_parents(
  p_child uuid, p_kind public.notification_kind, p_message text, p_link text default null
) returns void
language sql security definer set search_path = public as $$
  insert into public.notifications (recipient_id, phone, child_id, kind, message, link)
  select p.id, p.phone, p_child, p_kind, p_message, p_link
  from public.child_parents cp
  join public.profiles p on p.id = cp.parent_id
  where cp.child_id = p_child;
$$;

-- doar triggerele (care rulează ca owner) au voie să o cheme
revoke execute on function public.notify_parents(uuid, public.notification_kind, text, text) from public, anon, authenticated;

-- ── Consum automat al abonamentelor ──────────────────────────────────
-- Rulează la fiecare inserare/modificare/ștergere în `attendance`:
--   • „prezent” → consumă o ședință din abonamentul valabil (cel specific grupei are prioritate,
--     apoi cel mai vechi) și reține în attendance.subscription_id ce abonament a fost folosit;
--   • prezent → absent, sau ștergere → ședința se restituie;
--   • când rămân 2, 1 sau 0 ședințe → notificare către părinți;
--   • absență nouă → notificare către părinți.
-- subscription_id nu poate fi setat din aplicație: e mereu calculat aici.
create or replace function public.attendance_consume() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_group      uuid;
  v_group_name text;
  v_date       date;
  v_child_name text;
  v_sub        public.subscriptions%rowtype;
  v_left       int;
  v_new_absent boolean := false;
begin
  if tg_op = 'DELETE' then
    if old.subscription_id is not null then
      update public.subscriptions set sessions_used = greatest(sessions_used - 1, 0)
      where id = old.subscription_id and kind = 'sedinte';
    end if;
    return old;
  end if;

  if tg_op = 'INSERT' then
    new.subscription_id := null;
    v_new_absent := new.status = 'absent';
  else
    new.subscription_id := old.subscription_id;
    v_new_absent := new.status = 'absent' and old.status <> 'absent';
    if old.subscription_id is not null
       and (new.status <> 'prezent' or new.child_id <> old.child_id or new.session_id <> old.session_id) then
      update public.subscriptions set sessions_used = greatest(sessions_used - 1, 0)
      where id = old.subscription_id and kind = 'sedinte';
      new.subscription_id := null;
    end if;
  end if;

  new.marked_at := now();
  new.marked_by := coalesce(public.me(), new.marked_by);

  select s.group_id, s.held_on, g.name into v_group, v_date, v_group_name
  from public.sessions s join public.groups g on g.id = s.group_id
  where s.id = new.session_id;
  select full_name into v_child_name from public.children where id = new.child_id;

  if new.status = 'prezent' and new.subscription_id is null then
    select * into v_sub
    from public.subscriptions s
    where s.child_id = new.child_id
      and (s.group_id is null or s.group_id = v_group)
      and s.start_date <= v_date
      and (s.end_date is null or s.end_date >= v_date)
      and (s.kind = 'perioada' or s.sessions_used < s.sessions_total)
    order by (s.group_id is null), s.start_date, s.created_at
    limit 1
    for update;

    if found then
      new.subscription_id := v_sub.id;
      if v_sub.kind = 'sedinte' then
        update public.subscriptions set sessions_used = sessions_used + 1
        where id = v_sub.id
        returning sessions_total - sessions_used into v_left;

        if v_left = 0 then
          perform public.notify_parents(new.child_id, 'abonament_expirat',
            format('Bună ziua! Abonamentul lui %s s-a încheiat: toate ședințele au fost folosite. '
                   'Vă rugăm să-l reînnoiți. — Sigma', v_child_name),
            '/parinte');
        elsif v_left <= 2 then
          perform public.notify_parents(new.child_id, 'abonament_expira',
            format('Bună ziua! Abonamentul lui %s mai are %s %s. Vă rugăm să-l reînnoiți la timp. — Sigma',
                   v_child_name, v_left, case when v_left = 1 then 'ședință' else 'ședințe' end),
            '/parinte');
        end if;
      end if;
    end if;
  end if;

  if v_new_absent then
    perform public.notify_parents(new.child_id, 'absenta',
      format('%s a lipsit la ședința din %s (%s). — Sigma',
             v_child_name, to_char(v_date, 'DD.MM.YYYY'), v_group_name),
      '/parinte');
  end if;

  return new;
end $$;

create trigger attendance_consume
before insert or update or delete on public.attendance
for each row execute function public.attendance_consume();

-- ── Feedback nou → notificare ────────────────────────────────────────
create or replace function public.feedback_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_name text;
begin
  select full_name into v_name from public.children where id = new.child_id;
  perform public.notify_parents(new.child_id, 'feedback_nou',
    format('Feedback nou pentru %s: „%s” — Sigma', v_name, left(new.body, 300)),
    '/parinte');
  return new;
end $$;

create trigger feedback_notify
after insert on public.feedback
for each row execute function public.feedback_notify();

-- ── Grupă invitată la eveniment → notificare cu link de confirmare ───
create or replace function public.event_group_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_event public.events%rowtype;
  v_link  text;
begin
  select * into v_event from public.events where id = new.event_id;
  v_link := '/parinte/evenimente/' || v_event.id;

  perform public.notify_parents(c.id, 'eveniment_nou',
    format('Eveniment nou: %s (%s), %s. Confirmați participarea lui %s:',
           v_event.title, v_event.kind,
           to_char(v_event.starts_at at time zone 'Europe/Bucharest', 'DD.MM.YYYY, HH24:MI'),
           c.full_name),
    v_link)
  from public.group_members gm
  join public.children c on c.id = gm.child_id
  where gm.group_id = new.group_id and c.active
    -- un copil din două grupe invitate primește o singură notificare
    and not exists (select 1 from public.notifications n where n.child_id = c.id and n.link = v_link);

  return new;
end $$;

create trigger event_group_notify
after insert on public.event_groups
for each row execute function public.event_group_notify();

-- ── Răspuns la eveniment: cine și când ───────────────────────────────
create or replace function public.rsvp_before_write() returns trigger
language plpgsql set search_path = public as $$
begin
  new.responded_by := coalesce(public.me(), new.responded_by);
  new.responded_at := now();
  return new;
end $$;

create trigger rsvp_before_write
before insert or update on public.event_rsvps
for each row execute function public.rsvp_before_write();

-- ── Fișă atribuită → câte un link unic per copil + notificare ────────
create or replace function public.assignment_fanout() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_title text;
  r       record;
begin
  select title into v_title from public.worksheets where id = new.worksheet_id;

  for r in
    insert into public.submissions (assignment_id, child_id)
    select new.id, c.id
    from public.children c
    where c.active
      and (c.id = new.child_id
           or c.id in (select child_id from public.group_members where group_id = new.group_id))
    on conflict do nothing
    returning child_id, token
  loop
    perform public.notify_parents(r.child_id, 'fisa_noua',
      format('%s are o fișă nouă: „%s”%s. Link pentru rezolvare:',
             (select full_name from public.children where id = r.child_id),
             v_title,
             case when new.due_at is not null
               then ' (termen: ' || to_char(new.due_at at time zone 'Europe/Bucharest', 'DD.MM, HH24:MI') || ')'
               else '' end),
      '/fisa/' || r.token);
  end loop;

  return new;
end $$;

create trigger assignment_fanout
after insert on public.assignments
for each row execute function public.assignment_fanout();
