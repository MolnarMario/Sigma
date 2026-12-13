-- ════════════════════════════════════════════════════════════════════
-- Sigma · Prezență cu plată restantă („pe datorie”)
--
-- Un copil fără ședințe disponibile (pachet epuizat, abonament expirat sau inexistent) poate fi
-- trecut prezent de profesor. Prezența rămâne fără abonament (attendance.subscription_id null) și
-- se numește „ședință restantă”:
--   • părinții primesc o notificare formală (`prezenta_restanta`), o singură dată per ședință;
--   • la următorul abonament adăugat sau prelungit, ședințele restante se sting automat din el,
--     cele mai vechi primele (vezi settle_attendance_debt).
-- ════════════════════════════════════════════════════════════════════

alter type public.notification_kind add value if not exists 'prezenta_restanta';

-- Aceeași funcție ca în 0002, plus: stingerea restanțelor și notificarea pentru prezența restantă.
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
  v_was_debt   boolean := false;
begin
  if tg_op = 'DELETE' then
    if old.subscription_id is not null then
      update public.subscriptions set sessions_used = greatest(sessions_used - 1, 0)
      where id = old.subscription_id and kind = 'sedinte';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' then
    -- Stingerea unei restanțe: settle_attendance_debt (trigger pe subscriptions) a ales abonamentul
    -- și a numărat deja ședința. Din aplicație (adâncime 1) subscription_id rămâne calculat mai jos.
    if pg_trigger_depth() > 1
       and old.subscription_id is null and new.subscription_id is not null
       and old.status = 'prezent' and new.status = 'prezent'
       and new.child_id = old.child_id and new.session_id = old.session_id then
      return new;
    end if;

    -- Abonamentul a fost șters (ON DELETE SET NULL): ședința devine restantă, fără altă notificare.
    if old.subscription_id is not null and new.subscription_id is null
       and not exists (select 1 from public.subscriptions where id = old.subscription_id) then
      return new;
    end if;
  end if;

  if tg_op = 'INSERT' then
    new.subscription_id := null;
    v_new_absent := new.status = 'absent';
  else
    new.subscription_id := old.subscription_id;
    v_new_absent := new.status = 'absent' and old.status <> 'absent';
    v_was_debt := old.status = 'prezent' and old.subscription_id is null
                  and new.child_id = old.child_id and new.session_id = old.session_id;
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
    elsif not v_was_debt then
      perform public.notify_parents(new.child_id, 'prezenta_restanta',
        format('Stimate părinte, vă informăm că %s a participat la ședința din %s (%s), însă aceasta '
               'nu a fost achitată, deoarece nu există un abonament activ care să o acopere. Ședința a fost '
               'înregistrată ca restantă și va fi regularizată la plata următorului abonament. '
               'Vă rugăm să reînnoiți abonamentul cât mai curând. — Sigma',
               v_child_name, to_char(v_date, 'DD.MM.YYYY'), v_group_name),
        '/parinte');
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

-- ── Stingerea restanțelor ────────────────────────────────────────────
-- Când adminul adaugă sau prelungește un abonament, ședințele restante ale copilului se leagă de el,
-- cele mai vechi primele:
--   • 'sedinte' : consumă câte o ședință din pachet pentru fiecare restanță, cât timp mai are loc
--                 (și restanțele de dinaintea începerii pachetului: asta înseamnă „pe datorie”);
--   • 'perioada': acoperă doar restanțele din intervalul plătit.
-- Abonamentul specific unei grupe acoperă doar restanțele din grupa respectivă.
create or replace function public.settle_attendance_debt() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_used    int;
  v_settled int := 0;
  r         record;
begin
  select sessions_used into v_used from public.subscriptions where id = new.id for update;

  for r in
    select a.session_id
    from public.attendance a
    join public.sessions s on s.id = a.session_id
    where a.child_id = new.child_id and a.status = 'prezent' and a.subscription_id is null
      and (new.group_id is null or s.group_id = new.group_id)
      and (new.end_date is null or s.held_on <= new.end_date)
      and (new.kind = 'sedinte' or s.held_on >= new.start_date)
    order by s.held_on, a.marked_at
    for update of a
  loop
    exit when new.kind = 'sedinte' and v_used + v_settled >= new.sessions_total;
    update public.attendance set subscription_id = new.id
    where session_id = r.session_id and child_id = new.child_id;
    v_settled := v_settled + 1;
  end loop;

  if new.kind = 'sedinte' and v_settled > 0 then
    update public.subscriptions set sessions_used = sessions_used + v_settled where id = new.id;
  end if;
  return null;
end $$;

revoke execute on function public.settle_attendance_debt() from public, anon, authenticated;

-- `update of` fără sessions_used: actualizarea consumului din funcție nu repornește triggerul.
create trigger settle_attendance_debt
after insert or update of kind, sessions_total, start_date, end_date, group_id on public.subscriptions
for each row execute function public.settle_attendance_debt();

-- ── Soldul văzut de profesor: plus numărul de ședințe restante din grupă ──
drop function public.teacher_balances(uuid);
create function public.teacher_balances(p_group uuid)
returns table(child_id uuid, kind public.subscription_kind, sessions_left int, debt int)
language sql stable security definer set search_path = '' as $$
  select gm.child_id, sub.kind, sub.sessions_left,
    (select count(*)::int from public.attendance a
     join public.sessions s on s.id = a.session_id
     where a.child_id = gm.child_id and s.group_id = gm.group_id
       and a.status = 'prezent' and a.subscription_id is null) as debt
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

revoke all on function public.teacher_balances(uuid) from public, anon;
grant execute on function public.teacher_balances(uuid) to authenticated;
