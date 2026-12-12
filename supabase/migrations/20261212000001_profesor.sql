-- Profesorul vede doar disponibilitatea pentru grupa sa. Prețurile, plățile
-- și notițele rămân private, fără a lărgi accesul la subscriptions.
create or replace function public.teacher_balances(p_group uuid)
returns table(child_id uuid, kind public.subscription_kind, sessions_left int)
language sql stable security definer set search_path = '' as $$
  select gm.child_id, sub.kind, sub.sessions_left
  from public.group_members gm
  join public.children c on c.id = gm.child_id and c.active
  left join lateral (
    select s.kind, s.sessions_total - s.sessions_used as sessions_left
    from public.subscriptions s
    where s.child_id = gm.child_id and (s.group_id = gm.group_id or s.group_id is null)
      and s.start_date <= (now() at time zone 'Europe/Bucharest')::date
      and (s.end_date is null or s.end_date >= (now() at time zone 'Europe/Bucharest')::date)
    -- Aceeași prioritate ca attendance_consume, cu un pachet epuizat
    -- drept ultimă opțiune pentru a afișa explicit zero.
    order by (s.kind = 'sedinte' and s.sessions_used >= s.sessions_total),
             (s.group_id is null), s.start_date, s.created_at
    limit 1
  ) sub on true
  where gm.group_id = p_group and public.my_role() = 'profesor' and public.teaches_group(p_group)
$$;

-- O singură tranzacție, cu drepturile profesorului și RLS. Actualizarea
-- ședinței serializează două salvări simultane pentru aceeași grupă și zi.
create or replace function public.save_attendance(p_group uuid, p_day date, p_topic text, p_marks jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_session uuid;
  v_child uuid;
  v_status public.attendance_status;
  v_count int := 0;
begin
  if public.my_role() is distinct from 'profesor' or not public.teaches_group(p_group)
    or not exists (select 1 from public.groups where id = p_group and active) then
    raise exception 'Grupa nu este disponibilă.';
  end if;
  if p_day is distinct from (now() at time zone 'Europe/Bucharest')::date then
    raise exception 'Data s-a schimbat. Redeschide prezența pentru azi.';
  end if;

  insert into public.sessions (group_id, held_on, topic)
  values (p_group, p_day, nullif(trim(p_topic), ''))
  on conflict (group_id, held_on) do update set topic = excluded.topic
  returning id into v_session;

  for v_child in
    select gm.child_id from public.group_members gm
    join public.children c on c.id = gm.child_id and c.active
    where gm.group_id = p_group order by gm.child_id
  loop
    v_count := v_count + 1;
    v_status := (p_marks ->> v_child::text)::public.attendance_status;
    if v_status is null then
      raise exception 'Lipsește o prezență. Verifică lista grupei.';
    end if;
    -- Un INSERT ... ON CONFLICT ar executa triggerul BEFORE INSERT
    -- de consum chiar și la o corectură sau la retrimiterea aceleiași liste.
    if exists (select 1 from public.attendance where session_id = v_session and child_id = v_child) then
      update public.attendance set status = v_status
      where session_id = v_session and child_id = v_child and status <> v_status;
    else
      insert into public.attendance (session_id, child_id, status)
      values (v_session, v_child, v_status);
    end if;
  end loop;
  if v_count = 0 or v_count <> (select count(*) from jsonb_object_keys(p_marks)) then
    raise exception 'Lista grupei s-a schimbat. Redeschide prezența.';
  end if;
  return v_session;
end $$;

revoke all on function public.teacher_balances(uuid), public.save_attendance(uuid,date,text,jsonb) from public, anon;
grant execute on function public.teacher_balances(uuid), public.save_attendance(uuid,date,text,jsonb) to authenticated;
