-- ════════════════════════════════════════════════════════════════════
-- Sigma · 0030 · Fișe de antrenament cu valori generate + bibliotecă pe subcapitole
--
--   worksheets.subchapter              clasă → capitol → subcapitol → fișă
--   duplicate_worksheet(id)            copie proprie a unei fișe din bibliotecă (cu exerciții și variante)
--   worksheet_items.template           șablonul exercițiului (variabile, condiții, formulă), doar pentru editor
--   item_variants                      variantele generate din șablon, cu cheile lor de corectare
--   save_worksheet_item(...)           exercițiul și variantele lui, într-o singură tranzacție
--   assignments.same_variant           toți elevii primesc aceleași valori
--   assignments.allow_retry            elevul poate relua fișa, cu alte valori
--   submissions.seed / history         ce variantă vede elevul; încercările anterioare
--   fisa_retry(token)                  arhivează încercarea trimisă și începe una nouă
--
-- Variantele se generează în editorul profesorului (care are voie să vadă răspunsurile) și se salvează aici.
-- Baza de date doar alege una per elev, deterministic după `seed`, așa că cheile tot nu ajung la elev.
-- ════════════════════════════════════════════════════════════════════

alter table public.worksheets      add column if not exists subchapter text;
alter table public.worksheet_items add column if not exists template jsonb;

create table if not exists public.item_variants (
  item_id   uuid not null references public.worksheet_items (id) on delete cascade,
  idx       int  not null check (idx >= 0),          -- 0..n-1, fără goluri (vezi save_worksheet_item)
  prompt    text not null,
  answer    jsonb not null,
  hint      text,
  solution  text,
  primary key (item_id, idx)
);

alter table public.item_variants enable row level security;
create policy admin_all on public.item_variants for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy teacher_library on public.item_variants for select to authenticated
  using ((select public.my_role()) = 'profesor');
create policy author_write on public.item_variants for all to authenticated
  using (exists (select 1 from public.worksheet_items wi join public.worksheets w on w.id = wi.worksheet_id
                 where wi.id = item_id and w.author_id = (select public.me())))
  with check (exists (select 1 from public.worksheet_items wi join public.worksheets w on w.id = wi.worksheet_id
                      where wi.id = item_id and w.author_id = (select public.me())));

alter table public.assignments add column if not exists same_variant boolean not null default false;
alter table public.assignments add column if not exists allow_retry  boolean not null default false;

alter table public.submissions add column if not exists seed int not null
  default floor(random() * 2147483647)::int;
-- [{score, max_score, started_at, submitted_at}], de la cea mai veche la cea mai nouă
alter table public.submissions add column if not exists history jsonb not null default '[]';

-- „Aceleași valori pentru toți”: seed-ul vine din atribuire, nu din elev.
create or replace function public.submission_seed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.assignments where id = new.assignment_id and same_variant) then
    new.seed := hashtext(new.assignment_id::text);
  end if;
  return new;
end $$;

drop trigger if exists submission_seed on public.submissions;
create trigger submission_seed
before insert on public.submissions
for each row execute function public.submission_seed();

-- Varianta pe care o vede un elev. Niciun rând → exercițiul nu are șablon.
create or replace function public.item_variant(p_item uuid, p_seed int)
returns setof public.item_variants
language sql stable set search_path = public as $$
  select v.* from public.item_variants v
  where v.item_id = p_item
    and v.idx = mod(abs(hashtext(p_item::text || ':' || p_seed::text)::bigint),
                    nullif((select count(*) from public.item_variants where item_id = p_item), 0))
$$;
revoke execute on function public.item_variant(uuid, int) from public, anon, authenticated;

-- ── Editor ───────────────────────────────────────────────────────────
-- Salvează exercițiul și variantele lui (sau le șterge, dacă p_variants e gol).
-- security invoker: RLS-ul decide dacă profesorul e autorul fișei.
create or replace function public.save_worksheet_item(p_id uuid, p_item jsonb, p_variants jsonb default '[]')
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  v_id   uuid := p_id;
  v_kind public.item_kind := (p_item ->> 'kind')::public.item_kind;
  v_n    int := jsonb_array_length(coalesce(p_variants, '[]'));
begin
  if v_n > 100 then
    raise exception 'Cel mult 100 de variante pe exercițiu.';
  end if;
  if v_n > 0 and v_kind <> 'numeric' then
    raise exception 'Valorile generate merg doar la exercițiile numerice.';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p_variants, '[]')) v
             where coalesce(trim(v ->> 'prompt'), '') = ''
                or jsonb_typeof(v -> 'answer' -> 'value') is distinct from 'number') then
    raise exception 'Fiecare variantă are nevoie de enunț și de un răspuns numeric.';
  end if;

  if v_id is null then
    insert into public.worksheet_items (worksheet_id, position, kind, prompt, options, answer, hint, solution, points, template)
    values ((p_item ->> 'worksheet_id')::uuid, coalesce((p_item ->> 'position')::int, 0), v_kind,
            p_item ->> 'prompt', nullif(p_item -> 'options', 'null'), p_item -> 'answer', p_item ->> 'hint', p_item ->> 'solution',
            coalesce((p_item ->> 'points')::numeric, 1), case when v_n > 0 then p_item -> 'template' end)
    returning id into v_id;
  else
    update public.worksheet_items set
      position = coalesce((p_item ->> 'position')::int, 0), kind = v_kind,
      prompt = p_item ->> 'prompt', options = nullif(p_item -> 'options', 'null'), answer = p_item -> 'answer',
      hint = p_item ->> 'hint', solution = p_item ->> 'solution',
      points = coalesce((p_item ->> 'points')::numeric, 1),
      template = case when v_n > 0 then p_item -> 'template' end
    where id = v_id;
    if not found then
      raise exception 'Exercițiul nu există sau nu îl poți modifica.';
    end if;
  end if;

  delete from public.item_variants where item_id = v_id;
  insert into public.item_variants (item_id, idx, prompt, answer, hint, solution)
  select v_id, (o.n - 1)::int, o.v ->> 'prompt', o.v -> 'answer',
         nullif(o.v ->> 'hint', ''), nullif(o.v ->> 'solution', '')
  from jsonb_array_elements(coalesce(p_variants, '[]')) with ordinality as o(v, n);

  return v_id;
end $$;
revoke execute on function public.save_worksheet_item(uuid, jsonb, jsonb) from public, anon;
grant  execute on function public.save_worksheet_item(uuid, jsonb, jsonb) to authenticated;

-- Copie proprie a oricărei fișe din bibliotecă: exercițiile și variantele, fără atribuiri.
create or replace function public.duplicate_worksheet(p_id uuid)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  v_new  uuid;
  v_item uuid;
  r      record;
begin
  insert into public.worksheets (title, description, chapter, subchapter, grade, author_id)
  select title || ' (copie)', description, chapter, subchapter, grade, public.me()
  from public.worksheets where id = p_id
  returning id into v_new;
  if v_new is null then
    raise exception 'Fișa nu există.';
  end if;

  for r in select * from public.worksheet_items where worksheet_id = p_id order by position, id loop
    insert into public.worksheet_items (worksheet_id, position, kind, prompt, options, answer, hint, solution, points, template)
    values (v_new, r.position, r.kind, r.prompt, r.options, r.answer, r.hint, r.solution, r.points, r.template)
    returning id into v_item;
    insert into public.item_variants (item_id, idx, prompt, answer, hint, solution)
    select v_item, idx, prompt, answer, hint, solution from public.item_variants where item_id = r.id;
  end loop;
  return v_new;
end $$;
revoke execute on function public.duplicate_worksheet(uuid) from public, anon;
grant  execute on function public.duplicate_worksheet(uuid) to authenticated;

-- ── Rezolvare ────────────────────────────────────────────────────────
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

  v_state := coalesce(v_sub.progress -> p_item::text, '{}'::jsonb);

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

-- Reia fișa cu alte valori: încercarea trimisă trece în istoric, progresul se golește.
-- Link-ul rămâne același, deci și cel din mesajul primit de părinte.
create or replace function public.fisa_retry(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_sub   public.submissions%rowtype;
  v_retry boolean;
begin
  select * into v_sub from public.submissions where token = p_token for update;
  if not found then
    raise exception 'Link invalid sau expirat.' using errcode = 'P0002';
  end if;
  select allow_retry into v_retry from public.assignments where id = v_sub.assignment_id;
  if not v_retry then
    raise exception 'Profesorul nu a permis reluarea acestei fișe.' using errcode = 'P0001';
  end if;
  if v_sub.submitted_at is null then
    raise exception 'Trimite fișa înainte să o reiei.' using errcode = 'P0001';
  end if;
  if jsonb_array_length(v_sub.history) >= 50 then
    raise exception 'Ai reluat fișa de prea multe ori.' using errcode = 'P0001';
  end if;

  update public.submissions set
    history = history || jsonb_build_array(jsonb_build_object(
      'score', score, 'max_score', max_score, 'started_at', started_at, 'submitted_at', submitted_at)),
    progress = '{}', score = null, max_score = null, started_at = null, submitted_at = null,
    seed = floor(random() * 2147483647)::int
  where id = v_sub.id;

  return jsonb_build_object('attempt', jsonb_array_length(v_sub.history) + 2);
end $$;
revoke execute on function public.fisa_retry(text) from public;
grant  execute on function public.fisa_retry(text) to anon, authenticated;

-- ── Rezultate ────────────────────────────────────────────────────────
-- Scorul afișat e al ultimei încercări trimise (în lucru la o reluare → rămâne cel anterior).
-- `attempts` = câte încercări au fost trimise.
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
  jsonb_array_length(sub.history) + (sub.submitted_at is not null)::int as attempts
from public.submissions sub
join public.assignments a on a.id = sub.assignment_id
join public.worksheets  w on w.id = a.worksheet_id
join public.children    c on c.id = sub.child_id
left join lateral (select sub.history -> -1 as h) last on true;
