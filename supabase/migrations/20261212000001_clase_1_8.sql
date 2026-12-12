-- ════════════════════════════════════════════════════════════════════
-- Sigma · Clasele sunt doar I–VIII (fără pregătitoare și fără liceu).
--
-- Constrângerile vechi permiteau 0–12. Cele noi sunt NOT VALID: se aplică
-- la orice inserare/modificare de acum încolo, dar nu blochează migrarea
-- dacă există deja rânduri vechi în afara intervalului.
-- ════════════════════════════════════════════════════════════════════

alter table public.children   drop constraint if exists children_grade_check;
alter table public.children   add  constraint children_grade_check   check (grade between 1 and 8) not valid;

alter table public.groups     drop constraint if exists groups_grade_check;
alter table public.groups     add  constraint groups_grade_check     check (grade between 1 and 8) not valid;

alter table public.worksheets drop constraint if exists worksheets_grade_check;
alter table public.worksheets add  constraint worksheets_grade_check check (grade between 1 and 8) not valid;
