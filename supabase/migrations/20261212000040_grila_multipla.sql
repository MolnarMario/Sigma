-- Validate new and edited items without rewriting previously assigned worksheets.
create or replace function public.valid_choice_key(opts jsonb, key_data jsonb)
returns boolean language plpgsql immutable as $$
declare
  n int;
  picks jsonb;
begin
  if jsonb_typeof(opts) is distinct from 'array' or jsonb_typeof(key_data) is distinct from 'object' then
    return false;
  end if;
  n := jsonb_array_length(opts);
  if n not between 2 and 5 or (key_data ? 'index') = (key_data ? 'indices') then
    return false;
  end if;
  if key_data ? 'index' then
    picks := jsonb_build_array(key_data -> 'index');
  else
    picks := key_data -> 'indices';
    if jsonb_typeof(picks) <> 'array' then return false; end if;
    if jsonb_array_length(picks) not between 2 and n then return false; end if;
  end if;
  return (select count(distinct v) = jsonb_array_length(picks)
          from jsonb_array_elements(picks) as p(v)
          where v in (select to_jsonb(i) from generate_series(0, n - 1) as g(i)));
end $$;

alter table public.worksheet_items add constraint worksheet_item_choices check (
  case kind
    when 'grila' then public.valid_choice_key(options, answer)
    when 'completare' then case when jsonb_typeof(answer -> 'accepted') = 'array'
      then jsonb_array_length(answer -> 'accepted') between 1 and 5 else false end
    else true
  end
) not valid;

create or replace function public.check_item_answer(
  p_kind public.item_kind, p_key jsonb, p_given jsonb
) returns boolean
language plpgsql immutable as $$
declare
  v_txt text;
  v_num numeric;
begin
  case p_kind
    when 'numeric' then
      v_num := public.parse_number(p_given ->> 'value');
      return coalesce(abs(v_num - (p_key ->> 'value')::numeric)
                      <= coalesce((p_key ->> 'tolerance')::numeric, 0), false);
    when 'grila' then
      if p_key ? 'indices' then
        return coalesce(
          jsonb_typeof(p_given -> 'indices') = 'array'
          and not (p_given ? 'index')
          and jsonb_array_length(p_given -> 'indices') = jsonb_array_length(p_key -> 'indices')
          and (p_given -> 'indices') @> (p_key -> 'indices')
          and (p_given -> 'indices') <@ (p_key -> 'indices'), false);
      end if;
      return coalesce(not (p_given ? 'indices') and (p_given ->> 'index')::int = (p_key ->> 'index')::int, false);
    when 'adevarat_fals' then
      return coalesce((p_given ->> 'value')::boolean = (p_key ->> 'value')::boolean, false);
    when 'completare' then
      v_txt := public.completion_text(p_given ->> 'value');
      return v_txt <> '' and exists (
        select 1 from jsonb_array_elements_text(p_key -> 'accepted') a
        where public.completion_text(a) = v_txt);
  end case;
  return false;
exception when others then
  return false;
end $$;

-- Same as 20261212000030 (variants, attempts, retry), plus `multiple` so the student sees checkboxes without the key.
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
        'has_hint', coalesce(v.hint, wi.hint) is not null,
        'state',    s.progress -> wi.id::text,
        'hint',     case when coalesce((s.progress -> wi.id::text ->> 'attempts')::int, 0) >= 1
                          and not coalesce((s.progress -> wi.id::text ->> 'done')::boolean, false)
                         then coalesce(v.hint, wi.hint) end,
        'solution', case when coalesce((s.progress -> wi.id::text ->> 'done')::boolean, false)
                           or s.submitted_at is not null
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
