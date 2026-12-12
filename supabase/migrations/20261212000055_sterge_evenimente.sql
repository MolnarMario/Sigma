-- Profesorul își poate șterge evenimentele pe care le-a organizat.
-- Adminul le poate șterge pe toate prin politica admin_all existentă.
-- Invitațiile, grupele invitate și confirmările dispar prin on delete cascade.
create policy author_delete on public.events for delete to authenticated
  using (created_by = (select public.me()) and (select public.my_role()) = 'profesor');

-- Invitațiile încă netrimise nu mai pleacă după ștergerea evenimentului.
create or replace function public.event_deleted() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.notifications
  where kind = 'eveniment_nou' and status = 'in_asteptare'
    and link = '/parinte/evenimente/' || old.id;
  return old;
end $$;
revoke all on function public.event_deleted() from public, anon, authenticated;

create trigger event_deleted after delete on public.events
for each row execute function public.event_deleted();
