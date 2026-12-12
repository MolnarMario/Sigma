-- Păstrăm legătura cu mesajul original pentru a corecta doar notificările
-- aflate încă în așteptare, fără a dubla mesajul la fiecare editare.
alter table public.notifications add column feedback_id uuid
  references public.feedback(id) on delete set null;
create index on public.notifications(feedback_id) where feedback_id is not null;

-- Pentru datele existente asociem numai mesajele care au o singură potrivire.
with matches as (
  select n.id, f.id as feedback_id, count(*) over (partition by n.id) as candidates
  from public.notifications n
  join public.feedback f on f.child_id = n.child_id
  join public.children c on c.id = f.child_id
  where n.kind = 'feedback_nou' and n.status = 'in_asteptare'
    and n.message = format('Feedback nou pentru %s: „%s” — Sigma', c.full_name, left(f.body, 300))
)
update public.notifications n set feedback_id = m.feedback_id
from matches m where n.id = m.id and m.candidates = 1;

create or replace function public.feedback_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_message text;
begin
  select format('Feedback nou pentru %s: „%s” — Sigma', c.full_name, left(new.body, 300))
    into v_message from public.children c where c.id = new.child_id;
  if tg_op = 'INSERT' then
    insert into public.notifications (feedback_id, recipient_id, phone, child_id, kind, message, link)
    select new.id, p.id, p.phone, new.child_id, 'feedback_nou', v_message, '/parinte'
    from public.child_parents cp join public.profiles p on p.id = cp.parent_id
    where cp.child_id = new.child_id;
  else
    update public.notifications set message = v_message
    where feedback_id = new.id and child_id = new.child_id
      and kind = 'feedback_nou' and status = 'in_asteptare';
  end if;
  return new;
end $$;

create trigger feedback_edited after update of body on public.feedback
for each row when (old.body is distinct from new.body) execute function public.feedback_notify();
