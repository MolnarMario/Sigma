-- Normalize notation only. In simplification exercises 4/6 must remain distinct from 2/3.
create or replace function public.completion_text(p text) returns text
language plpgsql immutable as $$
declare
  v text := lower(regexp_replace(coalesce(p, ''), '\s', '', 'g'));
begin
  v := regexp_replace(v, '^\$\$?(.+?)\$\$?$', '\1');
  v := regexp_replace(v, '\\[dt]frac', '\\frac', 'g');
  v := regexp_replace(v, '\\(left|right)([()[\]|])', '\2', 'g');
  v := regexp_replace(v, '([\^_])\{([a-z0-9])\}', '\1\2', 'g');
  return regexp_replace(v, '^(-?)\\frac\{(-?[a-z0-9]+)\}\{(-?[a-z0-9]+)\}$', '\1\2/\3');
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
      v_txt := public.completion_text(p_given ->> 'value');
      return v_txt <> '' and exists (
        select 1 from jsonb_array_elements_text(p_key -> 'accepted') a
        where public.completion_text(a) = v_txt);
  end case;
  return false;
exception when others then
  return false;   -- răspuns în format greșit = răspuns greșit, nu eroare
end $$;
