alter table public.children add column birth_date date
  check (birth_date <= (now() at time zone 'Europe/Bucharest')::date);
alter table public.events add column audience text;

-- Invitațiile individuale rămân valabile chiar dacă un copil schimbă grupa.
create table public.event_children (
  event_id uuid not null references public.events(id) on delete cascade,
  child_id uuid not null references public.children(id) on delete cascade,
  primary key(event_id, child_id)
);
create index on public.event_children(child_id);
alter table public.event_children enable row level security;
create policy admin_all on public.event_children for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create or replace function public.can_see_event(p_event uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_admin()
    or exists (select 1 from public.events where id = p_event and created_by = public.me())
    or exists (select 1 from public.event_groups eg where eg.event_id = p_event
      and (public.teaches_group(eg.group_id) or public.is_parent_in_group(eg.group_id)))
    or exists (select 1 from public.event_children ec where ec.event_id = p_event
      and public.is_parent_of(ec.child_id))
$$;

create or replace function public.child_invited(p_event uuid, p_child uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.event_children where event_id = p_event and child_id = p_child)
    or exists (
      select 1 from public.event_groups eg join public.group_members gm on gm.group_id = eg.group_id
      where eg.event_id = p_event and gm.child_id = p_child
    )
$$;

create policy related_select on public.event_children for select to authenticated
  using (public.is_parent_of(child_id) or (public.teaches_child(child_id) and public.can_see_event(event_id)));
alter policy teacher_select on public.event_rsvps
  using (public.teaches_child(child_id) and public.can_see_event(event_id));

-- Crearea și invitarea sunt atomice. Nu acordăm profesorilor drept general
-- de scriere în events sau event_children. La completarea listei verificăm autorul.
create or replace function public.teacher_event(
  p_children uuid[], p_event uuid default null, p_title text default null,
  p_kind public.event_kind default 'atelier', p_start timestamp default null,
  p_minutes integer default 60, p_location text default null,
  p_description text default null, p_audience text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  activity public.events%rowtype;
  start_time timestamptz := p_start at time zone 'Europe/Bucharest';
  guest uuid;
begin
  if public.my_role() is distinct from 'profesor' then
    raise exception 'Doar profesorii pot organiza această activitate.';
  end if;
  if coalesce(cardinality(p_children), 0) = 0 then
    raise exception 'Alege cel puțin un copil.';
  end if;
  if p_event is null then
    if nullif(trim(p_title), '') is null then raise exception 'Completează numele activității.'; end if;
    if start_time is null or start_time <= now() or start_time at time zone 'Europe/Bucharest' <> p_start then
      raise exception 'Alege o dată și o oră valide în viitor.';
    end if;
    if p_minutes is null or p_minutes not between 1 and 1440 then
      raise exception 'Durata trebuie să fie între 1 și 1440 de minute.';
    end if;
    insert into public.events(title, kind, starts_at, ends_at, location, description, audience, created_by)
    values (trim(p_title), p_kind, start_time, start_time + make_interval(mins => p_minutes),
            nullif(trim(p_location), ''), nullif(trim(p_description), ''), nullif(trim(p_audience), ''), public.me())
    returning * into activity;
  else
    select * into activity from public.events
    where id = p_event and created_by = public.me() and starts_at > now() for update;
    if not found then raise exception 'Nu poți adăuga invitați la acest eveniment.'; end if;
  end if;

  for guest in select distinct unnest(p_children) loop
    if not exists (
      select 1 from public.children c join public.group_members gm on gm.child_id = c.id
      join public.groups g on g.id = gm.group_id
      where c.id = guest and c.active and g.active and g.teacher_id = public.me()
    ) then raise exception 'Poți invita doar copii activi din grupele tale active.'; end if;
    if public.child_invited(activity.id, guest) then continue; end if;
    insert into public.event_children(event_id, child_id) values (activity.id, guest);
    perform public.notify_parents(guest, 'eveniment_nou',
      format('Eveniment nou: %s (%s), %s. Confirmați participarea lui %s:',
        activity.title, activity.kind, to_char(activity.starts_at at time zone 'Europe/Bucharest', 'DD.MM.YYYY, HH24:MI'), c.full_name),
      '/parinte/evenimente/' || activity.id)
    from public.children c where c.id = guest;
  end loop;
  return activity.id;
end $$;

revoke all on function public.teacher_event(uuid[],uuid,text,public.event_kind,timestamp,integer,text,text,text) from public, anon;
grant execute on function public.teacher_event(uuid[],uuid,text,public.event_kind,timestamp,integer,text,text,text) to authenticated;
