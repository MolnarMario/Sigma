-- Elevul poate continua un exercițiu neterminat. După încheiere vede doar starea.
create or replace function public.practice_state(p_state jsonb) returns jsonb
language sql immutable strict set search_path = public as $$
  select jsonb_build_object('attempts', p_state -> 'attempts', 'done', p_state -> 'done')
    || case when (p_state ->> 'done')::boolean then '{}'::jsonb
            else jsonb_build_object('answer', p_state -> 'answer') end
$$;

create or replace function public.fisa_get(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'title',        w.title,
    'description',  w.description,
    'child_name',   c.full_name,
    'due_at',       a.due_at,
    'started_at',   s.started_at,
    'submitted_at', s.submitted_at,
    'score',        s.score,
    'max_score',    s.max_score,
    'attempt',      jsonb_array_length(s.history) + 1,
    'can_retry',    a.allow_retry,
    'items', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id',       wi.id,
        'position', wi.position,
        'kind',     wi.kind,
        'prompt',   coalesce(v.prompt, wi.prompt),
        'options',  wi.options,
        'multiple', wi.kind = 'grila' and wi.answer ? 'indices',
        'points',   wi.points,
        'has_hint', not a.allow_retry and coalesce(v.hint, wi.hint) is not null,
        'state',    case when a.allow_retry then public.practice_state(s.progress -> wi.id::text)
                         else s.progress -> wi.id::text end,
        'hint',     case when not a.allow_retry and coalesce((s.progress -> wi.id::text ->> 'attempts')::int, 0) >= 1
                          and not coalesce((s.progress -> wi.id::text ->> 'done')::boolean, false)
                         then coalesce(v.hint, wi.hint) end,
        'solution', case when not a.allow_retry and (coalesce((s.progress -> wi.id::text ->> 'done')::boolean, false)
                           or s.submitted_at is not null)
                         then case when v.item_id is not null then v.solution else wi.solution end end
      ) order by wi.position), '[]'::jsonb)
      from public.worksheet_items wi
      left join lateral public.item_variant(wi.id, s.seed) v on true
      where wi.worksheet_id = w.id
    )
  )
  from public.submissions s
  join public.assignments a on a.id = s.assignment_id
  join public.worksheets  w on w.id = a.worksheet_id
  join public.children    c on c.id = s.child_id
  where s.token = p_token
$$;

create or replace function public.fisa_check(p_token text, p_item uuid, p_answer jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_sub      public.submissions%rowtype;
  v_item     public.worksheet_items%rowtype;
  v_var      public.item_variants%rowtype;
  v_state    jsonb;
  v_attempts int;
  v_correct  boolean;
  v_done     boolean;
  v_retry    boolean;
begin
  select * into v_sub from public.submissions where token = p_token for update;
  if not found then
    raise exception 'Link invalid sau expirat.' using errcode = 'P0002';
  end if;
  if v_sub.submitted_at is not null then
    raise exception 'Fișa a fost deja trimisă.' using errcode = 'P0001';
  end if;

  select wi.* into v_item
  from public.worksheet_items wi
  join public.assignments a on a.worksheet_id = wi.worksheet_id
  where a.id = v_sub.assignment_id and wi.id = p_item;
  if not found then
    raise exception 'Exercițiul nu face parte din această fișă.' using errcode = 'P0002';
  end if;

  -- exercițiu cu șablon: cheia, indiciul și soluția vin din varianta elevului
  select * into v_var from public.item_variant(p_item, v_sub.seed);
  if found then
    v_item.answer   := v_var.answer;
    v_item.hint     := coalesce(v_var.hint, v_item.hint);
    v_item.solution := v_var.solution;
  end if;

  select allow_retry into v_retry from public.assignments where id = v_sub.assignment_id;
  v_state := coalesce(v_sub.progress -> p_item::text, '{}'::jsonb);

  if coalesce((v_state ->> 'done')::boolean, false) then
    if v_retry then return public.practice_state(v_state); end if;
    return v_state || jsonb_build_object('solution', v_item.solution, 'correct_answer', v_item.answer);
  end if;

  v_attempts := coalesce((v_state ->> 'attempts')::int, 0) + 1;
  v_correct  := public.check_item_answer(v_item.kind, v_item.answer, p_answer);
  v_done     := v_correct or v_attempts >= 2;

  v_state := jsonb_build_object(
    'answer',   p_answer,
    'attempts', v_attempts,
    'correct',  v_correct,
    'done',     v_done,
    'earned',   case when v_correct and v_attempts = 1 then v_item.points
                     when v_correct                    then v_item.points / 2
                     else 0 end
  );

  update public.submissions
  set progress   = progress || jsonb_build_object(p_item::text, v_state),
      started_at = coalesce(started_at, now())
  where id = v_sub.id;

  if v_retry then return public.practice_state(v_state); end if;
  return v_state || jsonb_build_object(
    'hint',           case when not v_done then v_item.hint end,
    'solution',       case when v_done then v_item.solution end,
    'correct_answer', case when v_done then v_item.answer end
  );
end $$;

-- Istoricul include și ultima trimitere, înainte ca elevul să reia fișa.
create or replace view public.v_submissions with (security_invoker = true) as
select
  sub.id, sub.assignment_id, sub.child_id, c.full_name as child_name,
  a.worksheet_id, w.title as worksheet_title, a.group_id, a.due_at,
  coalesce(sub.score, (last.h ->> 'score')::numeric(8,2))         as score,
  coalesce(sub.max_score, (last.h ->> 'max_score')::numeric(8,2)) as max_score,
  sub.started_at,
  coalesce(sub.submitted_at, (last.h ->> 'submitted_at')::timestamptz) as submitted_at,
  case when coalesce(sub.max_score, (last.h ->> 'max_score')::numeric) > 0
       then round(100 * coalesce(sub.score, (last.h ->> 'score')::numeric)
                      / coalesce(sub.max_score, (last.h ->> 'max_score')::numeric)) end as percent,
  jsonb_array_length(sub.history) + (sub.submitted_at is not null)::int as attempts,
  a.allow_retry,
  sub.history || case when sub.submitted_at is null then '[]'::jsonb else
    jsonb_build_array(jsonb_build_object('score', sub.score, 'max_score', sub.max_score,
      'started_at', sub.started_at, 'submitted_at', sub.submitted_at)) end as attempt_log,
  sub.submitted_at is null and jsonb_array_length(sub.history) > 0 as retry_in_progress
from public.submissions sub
join public.assignments a on a.id = sub.assignment_id
join public.worksheets  w on w.id = a.worksheet_id
join public.children    c on c.id = sub.child_id
left join lateral (select sub.history -> -1 as h) last on true;
