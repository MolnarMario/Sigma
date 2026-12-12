-- Normalize notation only. In simplification exercises 4/6 must remain distinct from 2/3.
create or replace function public.completion_text(p text) returns text
language plpgsql immutable as $$
declare
  v text := lower(coalesce(p, ''));
begin
  -- Match complete LaTeX commands before removing spaces separating them from letters.
  v := regexp_replace(v, '\\(le|ge|ne)q(?![a-z])', '\\\1', 'g');
  v := regexp_replace(v, '\\div(?![a-z])', '/', 'g');
  v := regexp_replace(v, '\s', '', 'g');
  v := regexp_replace(v, '^\$\$?(.+?)\$\$?$', '\1');
  v := regexp_replace(v, '\\[dt]frac', '\\frac', 'g');
  v := regexp_replace(v, '\\(left|right)([()[\]|])', '\2', 'g');
  v := regexp_replace(v, '([\^_])\{([a-z0-9])\}', '\1\2', 'g');
  return regexp_replace(v, '^(-?)\\frac\{(-?[a-z0-9]+)\}\{(-?[a-z0-9]+)\}$', '\1\2/\3');
end $$;
