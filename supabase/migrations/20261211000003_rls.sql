-- ════════════════════════════════════════════════════════════════════
-- Sigma · 0003 · Row Level Security
-- Regula de aur: baza de date refuză singură accesul. Chiar dacă frontend-ul are un bug,
-- un profesor nu poate citi altă grupă și un părinte nu poate citi alt copil.
--   admin    → tot
--   profesor → doar grupele lui (și copiii din ele)
--   parinte  → doar copiii lui
--   anon     → nimic (fișele se rezolvă prin funcțiile din 0004, pe bază de token)
-- `(select f())` în loc de `f()` → Postgres calculează o singură dată per interogare.
-- ════════════════════════════════════════════════════════════════════

alter table public.profiles        enable row level security;
alter table public.children        enable row level security;
alter table public.child_parents   enable row level security;
alter table public.groups          enable row level security;
alter table public.group_members   enable row level security;
alter table public.subscriptions   enable row level security;
alter table public.sessions        enable row level security;
alter table public.attendance      enable row level security;
alter table public.feedback        enable row level security;
alter table public.events          enable row level security;
alter table public.event_groups    enable row level security;
alter table public.event_rsvps     enable row level security;
alter table public.worksheets      enable row level security;
alter table public.worksheet_items enable row level security;
alter table public.assignments     enable row level security;
alter table public.submissions     enable row level security;
alter table public.notifications   enable row level security;

-- Adminul poate tot, pe toate tabelele.
do $$
declare t text;
begin
  foreach t in array array[
    'profiles','children','child_parents','groups','group_members','subscriptions','sessions',
    'attendance','feedback','events','event_groups','event_rsvps','worksheets','worksheet_items',
    'assignments','submissions','notifications'
  ] loop
    execute format(
      'create policy admin_all on public.%I for all to authenticated
         using ((select public.is_admin())) with check ((select public.is_admin()))', t);
  end loop;
end $$;

-- ── profiles ─────────────────────────────────────────────────────────
create policy self_select on public.profiles for select to authenticated
  using (user_id = (select auth.uid()));
create policy self_update on public.profiles for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
-- numele profesorilor și al adminului sunt vizibile oricui e logat
create policy staff_visible on public.profiles for select to authenticated
  using (role in ('admin', 'profesor'));
-- profesorul vede părinții copiilor din grupele lui
create policy teacher_sees_parents on public.profiles for select to authenticated
  using (role = 'parinte' and exists (
    select 1 from public.child_parents cp
    where cp.parent_id = profiles.id and public.teaches_child(cp.child_id)));

-- ── children / child_parents ─────────────────────────────────────────
create policy teacher_select on public.children for select to authenticated
  using (public.teaches_child(id));
create policy parent_select on public.children for select to authenticated
  using (public.is_parent_of(id));

create policy related_select on public.child_parents for select to authenticated
  using (parent_id = (select public.me()) or public.teaches_child(child_id));

-- ── groups / group_members ───────────────────────────────────────────
create policy teacher_select on public.groups for select to authenticated
  using (teacher_id = (select public.me()));
create policy teacher_update on public.groups for update to authenticated
  using (teacher_id = (select public.me())) with check (teacher_id = (select public.me()));
create policy parent_select on public.groups for select to authenticated
  using (public.is_parent_in_group(id));

create policy related_select on public.group_members for select to authenticated
  using (public.teaches_group(group_id) or public.is_parent_of(child_id));

-- ── subscriptions ────────────────────────────────────────────────────
create policy parent_select on public.subscriptions for select to authenticated
  using (public.is_parent_of(child_id));

-- ── sessions / attendance ────────────────────────────────────────────
create policy teacher_all on public.sessions for all to authenticated
  using (public.teaches_group(group_id)) with check (public.teaches_group(group_id));
create policy parent_select on public.sessions for select to authenticated
  using (public.is_parent_in_group(group_id));

create policy teacher_all on public.attendance for all to authenticated
  using (public.can_mark_attendance(session_id, child_id))
  with check (public.can_mark_attendance(session_id, child_id));
create policy parent_select on public.attendance for select to authenticated
  using (public.is_parent_of(child_id));

-- ── feedback ─────────────────────────────────────────────────────────
create policy teacher_select on public.feedback for select to authenticated
  using (public.teaches_child(child_id));
create policy teacher_insert on public.feedback for insert to authenticated
  with check (public.teaches_child(child_id)
              and (group_id is null or public.teaches_group(group_id))
              and author_id = (select public.me()));
create policy author_update on public.feedback for update to authenticated
  using (author_id = (select public.me())) with check (author_id = (select public.me()));
create policy author_delete on public.feedback for delete to authenticated
  using (author_id = (select public.me()));
create policy parent_select on public.feedback for select to authenticated
  using (public.is_parent_of(child_id));

-- ── events / event_groups / event_rsvps ──────────────────────────────
create policy invited_select on public.events for select to authenticated
  using (public.can_see_event(id));

create policy related_select on public.event_groups for select to authenticated
  using (public.teaches_group(group_id) or public.is_parent_in_group(group_id));

create policy teacher_select on public.event_rsvps for select to authenticated
  using (public.teaches_child(child_id));
create policy parent_select on public.event_rsvps for select to authenticated
  using (public.is_parent_of(child_id));
create policy parent_insert on public.event_rsvps for insert to authenticated
  with check (public.is_parent_of(child_id) and public.child_invited(event_id, child_id));
create policy parent_update on public.event_rsvps for update to authenticated
  using (public.is_parent_of(child_id))
  with check (public.is_parent_of(child_id) and public.child_invited(event_id, child_id));

-- ── worksheets / worksheet_items ─────────────────────────────────────
-- Profesorii văd toate fișele (bibliotecă comună), dar modifică doar fișele proprii.
create policy teacher_library on public.worksheets for select to authenticated
  using ((select public.my_role()) = 'profesor');
create policy author_insert on public.worksheets for insert to authenticated
  with check ((select public.my_role()) = 'profesor' and author_id = (select public.me()));
create policy author_update on public.worksheets for update to authenticated
  using (author_id = (select public.me())) with check (author_id = (select public.me()));
create policy author_delete on public.worksheets for delete to authenticated
  using (author_id = (select public.me()));
-- părintele vede titlul fișelor primite de copilul lui (dar NU exercițiile/răspunsurile)
create policy parent_select on public.worksheets for select to authenticated
  using (exists (
    select 1 from public.assignments a
    join public.submissions s on s.assignment_id = a.id
    where a.worksheet_id = worksheets.id and public.is_parent_of(s.child_id)));

create policy teacher_library on public.worksheet_items for select to authenticated
  using ((select public.my_role()) = 'profesor');
create policy author_write on public.worksheet_items for all to authenticated
  using (exists (select 1 from public.worksheets w
                 where w.id = worksheet_id and w.author_id = (select public.me())))
  with check (exists (select 1 from public.worksheets w
                      where w.id = worksheet_id and w.author_id = (select public.me())));

-- ── assignments / submissions ────────────────────────────────────────
create policy teacher_select on public.assignments for select to authenticated
  using ((group_id is not null and public.teaches_group(group_id))
      or (child_id is not null and public.teaches_child(child_id)));
create policy teacher_insert on public.assignments for insert to authenticated
  with check (assigned_by = (select public.me())
              and ((group_id is not null and public.teaches_group(group_id))
                or (child_id is not null and public.teaches_child(child_id))));
create policy teacher_delete on public.assignments for delete to authenticated
  using (assigned_by = (select public.me()));
create policy parent_select on public.assignments for select to authenticated
  using (exists (select 1 from public.submissions s
                 where s.assignment_id = assignments.id and public.is_parent_of(s.child_id)));

-- scrierile în submissions se fac doar prin funcțiile fisa_* (0004)
create policy teacher_select on public.submissions for select to authenticated
  using (public.teaches_child(child_id));
create policy parent_select on public.submissions for select to authenticated
  using (public.is_parent_of(child_id));

-- ── notifications ────────────────────────────────────────────────────
create policy recipient_select on public.notifications for select to authenticated
  using (recipient_id = (select public.me()));
