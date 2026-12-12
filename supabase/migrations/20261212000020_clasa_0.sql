-- ════════════════════════════════════════════════════════════════════
-- Sigma · Școala din Cluj: clasele 0–VI, cu extindere posibilă până la VIII.
--
--   elevi, fișe: clasa 0 (pregătitoare) … VIII
--   grupe:       doar clasa 0 … VI (sau fără clasă, „Clase mixte”);
--                VII și VIII rămân ca clase de elev, dar fără grupe deocamdată.
--
-- Grupele vechi de clasa VII–VIII devin „Clase mixte”, ca să rămână editabile.
-- ════════════════════════════════════════════════════════════════════

update public.groups set grade = null where grade not between 0 and 6;

alter table public.children   drop constraint if exists children_grade_check;
alter table public.children   add  constraint children_grade_check   check (grade between 0 and 8);

alter table public.groups     drop constraint if exists groups_grade_check;
alter table public.groups     add  constraint groups_grade_check     check (grade between 0 and 6);

alter table public.worksheets drop constraint if exists worksheets_grade_check;
alter table public.worksheets add  constraint worksheets_grade_check check (grade between 0 and 8);
