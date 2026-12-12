-- Orar pe zile: o grupă cu mai multe zile de curs poate avea ore (și durate) diferite în fiecare zi.
-- day_times = {"1": {"start": "16:00", "end": "17:30"}, "3": {"start": "15:00", "end": "16:00"}}
-- (cheia = ziua, 1 = luni … 7 = duminică). Zilele fără intrare folosesc start_time / end_time.
create function public.valid_day_times(times jsonb, days smallint[]) returns boolean
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(times) is distinct from 'object' then false else not exists (
    select 1 from jsonb_each(times) as t (day, slot)
    where t.day not in ('1', '2', '3', '4', '5', '6', '7')
       or not (t.day = any (days::text[]))
       or jsonb_typeof(t.slot) is distinct from 'object'
       or coalesce(t.slot ->> 'start', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       or coalesce(t.slot ->> 'end', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       or t.slot ->> 'end' <= t.slot ->> 'start'
  ) end
$$;

alter table public.groups
  add column day_times jsonb not null default '{}'::jsonb,
  add constraint groups_day_times_valid check (public.valid_day_times(day_times, weekdays));
