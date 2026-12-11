-- ════════════════════════════════════════════════════════════════════
-- Sigma · 0004 · Fișe interactive: rezolvare pe bază de token (fără cont pentru copil)
--
--   fisa_get(token)                  → fișa, fără răspunsuri + progresul de până acum
--   fisa_check(token, item, answer)  → corect/greșit, indiciu, soluție
--   fisa_submit(token)               → scor final + notificare către părinte
--
-- Punctaj: corect din prima → punctaj întreg; corect după indiciu → jumătate;
-- două greșeli → se arată soluția, 0 puncte. Cheile de corectare nu părăsesc baza de date.
-- ════════════════════════════════════════════════════════════════════

-- Acceptă „0,5”, „0.5”, „1/2”, „-3/4”, „ 2 ”.
create or replace function public.parse_number(p text) returns numeric
language plpgsql immutable as $$
declare v text := replace(regexp_replace(coalesce(p, ''), '\s', '', 'g'), ',', '.');
begin
  if v ~ '^-?\d+(\.\d+)?/-?\d+(\.\d+)?$' then
    return split_part(v, '/', 1)::numeric / nullif(split_part(v, '/', 2)::numeric, 0);
  end if;
  return v::numeric;
exception when others then
  return null;
end $$;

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
      return coalesce((p_given ->> 'index')::int = (p_key ->> 'index')::int, false);
    when 'adevarat_fals' then
      return coalesce((p_given ->> 'value')::boolean = (p_key ->> 'value')::boolean, false);
    when 'completare' then
      -- fără majuscule și fără spații: „2 / 3” = „2/3”, „Doua Treimi” = „douatreimi”
      v_txt := lower(regexp_replace(coalesce(p_given ->> 'value', ''), '\s', '', 'g'));
      return v_txt <> '' and exists (
        select 1 from jsonb_array_elements_text(p_key -> 'accepted') a
        where lower(regexp_replace(a, '\s', '', 'g')) = v_txt);
  end case;
  return false;
exception when others then
  return false;   -- răspuns în format greșit = răspuns greșit, nu eroare
end $$;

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
    'items', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id',       wi.id,
        'position', wi.position,
        'kind',     wi.kind,
        'prompt',   wi.prompt,
        'options',  wi.options,
        'points',   wi.points,
        'has_hint', wi.hint is not null,
        'state',    s.progress -> wi.id::text,
        'hint',     case when coalesce((s.progress -> wi.id::text ->> 'attempts')::int, 0) >= 1
                          and not coalesce((s.progress -> wi.id::text ->> 'done')::boolean, false)
                         then wi.hint end,
        'solution', case when coalesce((s.progress -> wi.id::text ->> 'done')::boolean, false)
                           or s.submitted_at is not null
                         then wi.solution end
      ) order by wi.position), '[]'::jsonb)
      from public.worksheet_items wi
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
  v_state    jsonb;
  v_attempts int;
  v_correct  boolean;
  v_done     boolean;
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

  v_state := coalesce(v_sub.progress -> p_item::text, '{}'::jsonb);

  -- exercițiu deja închis: întoarcem starea, fără a mai număra încercări
  if coalesce((v_state ->> 'done')::boolean, false) then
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

  return v_state || jsonb_build_object(
    'hint',           case when not v_done then v_item.hint end,
    'solution',       case when v_done then v_item.solution end,
    'correct_answer', case when v_done then v_item.answer end
  );
end $$;

create or replace function public.fisa_submit(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_sub   public.submissions%rowtype;
  v_max   numeric;
  v_score numeric;
  v_title text;
  v_name  text;
begin
  select * into v_sub from public.submissions where token = p_token for update;
  if not found then
    raise exception 'Link invalid sau expirat.' using errcode = 'P0002';
  end if;
  if v_sub.submitted_at is not null then
    return jsonb_build_object('score', v_sub.score, 'max_score', v_sub.max_score, 'already_submitted', true);
  end if;

  select coalesce(sum(wi.points), 0),
         coalesce(sum(coalesce((v_sub.progress -> wi.id::text ->> 'earned')::numeric, 0)), 0),
         min(w.title)
  into v_max, v_score, v_title
  from public.assignments a
  join public.worksheets w on w.id = a.worksheet_id
  join public.worksheet_items wi on wi.worksheet_id = a.worksheet_id
  where a.id = v_sub.assignment_id;

  update public.submissions
  set score = v_score, max_score = v_max, submitted_at = now(), started_at = coalesce(started_at, now())
  where id = v_sub.id;

  select full_name into v_name from public.children where id = v_sub.child_id;
  perform public.notify_parents(v_sub.child_id, 'rezultat_fisa',
    format('%s a terminat fișa „%s”: %s din %s puncte. — Sigma',
           v_name, v_title, trim_scale(v_score), trim_scale(v_max)),
    '/parinte');

  return jsonb_build_object('score', v_score, 'max_score', v_max, 'already_submitted', false);
end $$;

-- Funcțiile fisa_* sunt singura cale prin care un vizitator neautentificat atinge datele.
revoke execute on function public.fisa_get(text)              from public;
revoke execute on function public.fisa_check(text, uuid, jsonb) from public;
revoke execute on function public.fisa_submit(text)           from public;
grant  execute on function public.fisa_get(text)              to anon, authenticated;
grant  execute on function public.fisa_check(text, uuid, jsonb) to anon, authenticated;
grant  execute on function public.fisa_submit(text)           to anon, authenticated;
