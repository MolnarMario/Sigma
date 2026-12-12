-- ════════════════════════════════════════════════════════════════════
-- Sigma · Clasele sunt doar I–VIII (fără pregătitoare și fără liceu).
--
-- Constrângerile vechi permiteau 0–12. Întâi aducem rândurile vechi în
-- interval (altfel nu mai pot fi editate), apoi punem constrângerea nouă:
--   elevi:       pregătitoare → I, liceu → VIII (clasa e obligatorie)
--   grupe, fișe: în afara I–VIII → fără clasă („Clase mixte”)
-- ════════════════════════════════════════════════════════════════════

update public.children   set grade = least(greatest(grade, 1), 8) where grade not between 1 and 8;
update public.groups     set grade = null where grade not between 1 and 8;
update public.worksheets set grade = null where grade not between 1 and 8;

alter table public.children   drop constraint if exists children_grade_check;
alter table public.children   add  constraint children_grade_check   check (grade between 1 and 8);

alter table public.groups     drop constraint if exists groups_grade_check;
alter table public.groups     add  constraint groups_grade_check     check (grade between 1 and 8);

alter table public.worksheets drop constraint if exists worksheets_grade_check;
alter table public.worksheets add  constraint worksheets_grade_check check (grade between 1 and 8);
