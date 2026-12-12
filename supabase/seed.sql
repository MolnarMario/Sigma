-- ════════════════════════════════════════════════════════════════════
-- Sigma · date fictive pentru demo
-- Datele calendaristice sunt relative la current_date, ca demo-ul să arate „proaspăt” oricând.
-- Prezențele sunt inserate prin trigger, deci consumul abonamentelor e calculat real.
--
-- Conturi demo (parola o setează scripts/create-demo-users.mjs, implicit „sigma2026”):
--   admin@sigma.demo            Admin
--   prof.ionescu@sigma.demo     Profesor (Clasa a V-a – grupa 1, Clasa a IV-a – grupa 1)
--   prof.marin@sigma.demo       Profesor (Clasa a VI-a – grupa 1)
--   parinte.popescu@sigma.demo  Părinte (Ana, cls. a V-a + Matei, cls. a IV-a)
--   parinte.dumitru@sigma.demo  Părinte (Sofia, cls. a V-a)
--   parinte.stan@sigma.demo     Părinte (David, cls. a VI-a + Teodora, cls. a IV-a)
--   parinte.georgescu@sigma.demo Părinte (Irina, cls. a V-a + Luca, cls. a VI-a)
--
-- PIN-ul modului copil pentru părinții demo: 123456
-- Link-uri de fișă pentru demo: /fisa/demo-ana  /fisa/demo-sofia  /fisa/demo-irina (deja rezolvată)
-- ════════════════════════════════════════════════════════════════════

-- ── Oameni ───────────────────────────────────────────────────────────
insert into public.profiles (id, email, role, full_name, phone) values
  ('10000000-0000-0000-0000-000000000001', 'admin@sigma.demo',             'admin',    'Administrator Sigma', '+40700000001'),
  ('10000000-0000-0000-0000-000000000002', 'prof.ionescu@sigma.demo',      'profesor', 'Ioana Ionescu',       '+40700000002'),
  ('10000000-0000-0000-0000-000000000003', 'prof.marin@sigma.demo',        'profesor', 'Mihai Marin',         '+40700000003'),
  ('10000000-0000-0000-0000-000000000011', 'parinte.popescu@sigma.demo',   'parinte',  'Elena Popescu',       '+40700000011'),
  ('10000000-0000-0000-0000-000000000012', 'parinte.dumitru@sigma.demo',   'parinte',  'Andrei Dumitru',      '+40700000012'),
  ('10000000-0000-0000-0000-000000000013', 'parinte.stan@sigma.demo',      'parinte',  'Cristina Stan',       '+40700000013'),
  ('10000000-0000-0000-0000-000000000014', 'parinte.georgescu@sigma.demo', 'parinte',  'Radu Georgescu',      '+40700000014');

insert into public.children (id, full_name, grade) values
  ('20000000-0000-0000-0000-000000000001', 'Ana Popescu',      5),
  ('20000000-0000-0000-0000-000000000002', 'Sofia Dumitru',    5),
  ('20000000-0000-0000-0000-000000000003', 'Irina Georgescu',  5),
  ('20000000-0000-0000-0000-000000000004', 'David Stan',       6),
  ('20000000-0000-0000-0000-000000000005', 'Luca Georgescu',   6),
  ('20000000-0000-0000-0000-000000000006', 'Matei Popescu',    4),
  ('20000000-0000-0000-0000-000000000007', 'Teodora Stan',     4);

-- Date fictive pentru afișarea vârstei în catalogul demo.
update public.children set birth_date = (current_date - d.age)::date
from (values
  ('20000000-0000-0000-0000-000000000001'::uuid, interval '11 years 3 months'),
  ('20000000-0000-0000-0000-000000000002', interval '10 years 11 months'),
  ('20000000-0000-0000-0000-000000000003', interval '11 years 5 months'),
  ('20000000-0000-0000-0000-000000000004', interval '12 years 2 months'),
  ('20000000-0000-0000-0000-000000000005', interval '12 years 1 month'),
  ('20000000-0000-0000-0000-000000000006', interval '10 years 2 months'),
  ('20000000-0000-0000-0000-000000000007', interval '9 years 11 months')
) as d(child_id, age) where children.id = d.child_id;

insert into public.child_parents (child_id, parent_id) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000011'),
  ('20000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000011'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000012'),
  ('20000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000013'),
  ('20000000-0000-0000-0000-000000000007', '10000000-0000-0000-0000-000000000013'),
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000014'),
  ('20000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000014');

-- ── Grupe ────────────────────────────────────────────────────────────
insert into public.groups (id, name, grade, teacher_id, weekdays, start_time, end_time) values
  ('30000000-0000-0000-0000-000000000001', 'Clasa a V-a – grupa 1',  5,
   '10000000-0000-0000-0000-000000000002', '{1,3}', '16:00', '17:30'),
  ('30000000-0000-0000-0000-000000000002', 'Clasa a VI-a – grupa 1', 6,
   '10000000-0000-0000-0000-000000000003', '{2,4}', '17:00', '18:30'),
  ('30000000-0000-0000-0000-000000000003', 'Clasa a IV-a – grupa 1', 4,
   '10000000-0000-0000-0000-000000000002', '{6}',   '10:00', '12:00');

insert into public.group_members (group_id, child_id) values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001'),
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002'),
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000003'),
  ('30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000004'),
  ('30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000005'),
  ('30000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000006'),
  ('30000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000007');

-- ── Abonamente (cu stări variate pentru dashboard) ───────────────────
insert into public.subscriptions (child_id, kind, sessions_total, start_date, end_date, price, paid, paid_at, notes) values
  -- Ana: 8 ședințe, după istoric rămân 2 → „expiră curând”
  ('20000000-0000-0000-0000-000000000001', 'sedinte',  8,    current_date - 40, null,              320, true,  now() - interval '40 days', null),
  -- Sofia: 8 ședințe, NEACHITAT
  ('20000000-0000-0000-0000-000000000002', 'sedinte',  8,    current_date - 40, null,              320, false, null, null),
  -- Irina: abonament lunar
  ('20000000-0000-0000-0000-000000000003', 'perioada', null, current_date - 20, current_date + 10, 300, true,  now() - interval '20 days', 'Abonament lunar'),
  -- David: 12 ședințe, mai are multe
  ('20000000-0000-0000-0000-000000000004', 'sedinte',  12,   current_date - 30, null,              450, true,  now() - interval '30 days', null),
  -- Luca: 4 ședințe, toate folosite → „expirat”
  ('20000000-0000-0000-0000-000000000005', 'sedinte',  4,    current_date - 30, null,              170, true,  now() - interval '30 days', 'Pachet de probă'),
  -- Matei: lunar, NEACHITAT
  ('20000000-0000-0000-0000-000000000006', 'perioada', null, current_date - 15, current_date + 15, 300, false, null, 'Abonament lunar'),
  -- Teodora: 10 ședințe
  ('20000000-0000-0000-0000-000000000007', 'sedinte',  10,   current_date - 15, null,              380, true,  now() - interval '15 days', null);

-- ── Ședințe trecute (pe zilele reale ale grupei) ─────────────────────
insert into public.sessions (group_id, held_on, topic, created_by)
select g.id, d.day, d.topic, g.teacher_id
from public.groups g
cross join lateral (
  select x::date as day,
         (array['Fracții ordinare', 'Puteri cu exponent natural', 'Divizibilitate',
                'Ecuații simple', 'Procente', 'Unghiuri și triunghiuri'])[1 + extract(doy from x)::int % 6] as topic
  from generate_series(current_date - 35, current_date - 1, interval '1 day') x
  where extract(isodow from x)::smallint = any (g.weekdays)
  order by x desc
  limit case g.id
          when '30000000-0000-0000-0000-000000000001' then 6
          when '30000000-0000-0000-0000-000000000002' then 4
          else 2 end
) d;

-- ── Prezențe: trigger-ul consumă abonamentele ────────────────────────
with s as (
  select id, group_id, row_number() over (partition by group_id order by held_on) as rn
  from public.sessions
)
insert into public.attendance (session_id, child_id, status, marked_by)
select s.id, gm.child_id,
  case
    when gm.child_id = '20000000-0000-0000-0000-000000000002' and s.rn in (2, 5) then 'absent'  -- Sofia
    when gm.child_id = '20000000-0000-0000-0000-000000000004' and s.rn = 2       then 'absent'  -- David
    when gm.child_id = '20000000-0000-0000-0000-000000000007' and s.rn = 1       then 'absent'  -- Teodora
    else 'prezent'
  end::public.attendance_status,
  g.teacher_id
from s
join public.group_members gm on gm.group_id = s.group_id
join public.groups g on g.id = s.group_id
order by s.group_id, s.rn;

-- ── Feedback ─────────────────────────────────────────────────────────
insert into public.feedback (child_id, group_id, author_id, body, created_at) values
  ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002',
   'Ana a lucrat foarte bine la fracții. Mai are de exersat aducerea la același numitor.', now() - interval '5 days'),
  ('20000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002',
   'Sofia înțelege repede, dar grăbește calculele. Îi recomand să verifice rezultatul.', now() - interval '5 days'),
  ('20000000-0000-0000-0000-000000000004', '30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000003',
   'David a rezolvat singur problema de bonus. Bravo!', now() - interval '3 days');

-- ── Evenimente ───────────────────────────────────────────────────────
insert into public.events (id, title, kind, description, location, starts_at, ends_at, created_by) values
  ('50000000-0000-0000-0000-000000000001', 'Atelier: origami și geometrie', 'atelier',
   'Construim poliedre din hârtie și descoperim formula lui Euler.', 'Sala 2',
   ((current_date + 4) + time '17:00') at time zone 'Europe/Bucharest', ((current_date + 4) + time '18:30') at time zone 'Europe/Bucharest', '10000000-0000-0000-0000-000000000001'),
  ('50000000-0000-0000-0000-000000000002', 'Serbarea de iarnă', 'serbare',
   'Program artistic, diplome și cozonac. Părinții sunt bineveniți!', 'Aula',
   ((current_date + 8) + time '12:00') at time zone 'Europe/Bucharest', ((current_date + 8) + time '14:00') at time zone 'Europe/Bucharest', '10000000-0000-0000-0000-000000000001'),
  ('50000000-0000-0000-0000-000000000003', 'Concursul de iarnă Sigma', 'concurs',
   'Concurs individual, 60 de minute, 12 probleme. Premii pentru primii trei de la fiecare clasă.', 'Sala 1',
   ((current_date + 10) + time '10:00') at time zone 'Europe/Bucharest', ((current_date + 10) + time '11:00') at time zone 'Europe/Bucharest', '10000000-0000-0000-0000-000000000001');

insert into public.event_groups (event_id, group_id) values
  ('50000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001'),
  ('50000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000001'),
  ('50000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000002'),
  ('50000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000003'),
  ('50000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000001'),
  ('50000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000002');

insert into public.event_rsvps (event_id, child_id, response, responded_by) values
  ('50000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000001', 'particip',    '10000000-0000-0000-0000-000000000011'),
  ('50000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000003', 'nu_particip', '10000000-0000-0000-0000-000000000014'),
  ('50000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000004', 'particip',    '10000000-0000-0000-0000-000000000013');

-- ── Fișă interactivă ─────────────────────────────────────────────────
insert into public.worksheets (id, title, description, chapter, grade, author_id) values
  ('60000000-0000-0000-0000-000000000001', 'Fracții – recapitulare',
   'Cinci exerciții scurte. La prima greșeală primești un indiciu.', 'Fracții', 5,
   '10000000-0000-0000-0000-000000000002');

insert into public.worksheet_items (id, worksheet_id, position, kind, prompt, options, answer, hint, solution, points) values
  ('61000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', 1, 'numeric',
   'Calculează $\dfrac{1}{2} + \dfrac{1}{3}$.',
   null, '{"value": 0.833333, "tolerance": 0.001}',
   'Adu fracțiile la același numitor: $6$.',
   '$\dfrac{1}{2} + \dfrac{1}{3} = \dfrac{3}{6} + \dfrac{2}{6} = \dfrac{5}{6}$', 2),
  ('61000000-0000-0000-0000-000000000002', '60000000-0000-0000-0000-000000000001', 2, 'grila',
   'Care fracție este echivalentă cu $\dfrac{2}{4}$?',
   '["$\\dfrac{1}{3}$", "$\\dfrac{1}{2}$", "$\\dfrac{3}{4}$", "$\\dfrac{4}{2}$"]', '{"index": 1}',
   'Simplifică fracția prin $2$.',
   '$\dfrac{2}{4} = \dfrac{2:2}{4:2} = \dfrac{1}{2}$', 1),
  ('61000000-0000-0000-0000-000000000003', '60000000-0000-0000-0000-000000000001', 3, 'adevarat_fals',
   'Adevărat sau fals: $\dfrac{3}{5} > \dfrac{3}{7}$',
   null, '{"value": true}',
   'Când numărătorii sunt egali, e mai mare fracția cu numitorul mai mic.',
   'Adevărat: $5 < 7$, deci $\dfrac{3}{5} > \dfrac{3}{7}$.', 1),
  ('61000000-0000-0000-0000-000000000004', '60000000-0000-0000-0000-000000000001', 4, 'completare',
   'Simplifică la maximum fracția $\dfrac{12}{18}$. Scrie rezultatul sub forma a/b.',
   null, '{"accepted": ["2/3"]}',
   'Cel mai mare divizor comun al numerelor $12$ și $18$ este $6$.',
   '$\dfrac{12}{18} = \dfrac{12:6}{18:6} = \dfrac{2}{3}$', 2),
  ('61000000-0000-0000-0000-000000000005', '60000000-0000-0000-0000-000000000001', 5, 'numeric',
   'Cât reprezintă $25\%$ din $80$?',
   null, '{"value": 20}',
   '$25\% = \dfrac{1}{4}$',
   '$\dfrac{1}{4} \cdot 80 = 20$', 1);

-- Atribuire către grupa a V-a → trigger-ul creează câte un link per elev + notificări.
insert into public.assignments (id, worksheet_id, group_id, due_at, assigned_by) values
  ('70000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001',
   '30000000-0000-0000-0000-000000000001', ((current_date + 3) + time '20:00') at time zone 'Europe/Bucharest',
   '10000000-0000-0000-0000-000000000002');

-- Token-uri ușor de ținut minte pentru demo
update public.submissions set token = 'demo-' || lower(split_part(c.full_name, ' ', 1))
from public.children c
where c.id = submissions.child_id and submissions.assignment_id = '70000000-0000-0000-0000-000000000001';

update public.notifications n set link = '/fisa/' || s.token
from public.submissions s
where n.kind = 'fisa_noua' and n.child_id = s.child_id
  and s.assignment_id = '70000000-0000-0000-0000-000000000001';

-- Irina a rezolvat deja fișa (folosind exact funcțiile pe care le va folosi aplicația)
select public.fisa_check('demo-irina', '61000000-0000-0000-0000-000000000001', '{"value": "5/6"}');
select public.fisa_check('demo-irina', '61000000-0000-0000-0000-000000000002', '{"index": 1}');
select public.fisa_check('demo-irina', '61000000-0000-0000-0000-000000000003', '{"value": false}');  -- greșit
select public.fisa_check('demo-irina', '61000000-0000-0000-0000-000000000003', '{"value": true}');   -- corect după indiciu
select public.fisa_check('demo-irina', '61000000-0000-0000-0000-000000000004', '{"value": " 2/3 "}');
select public.fisa_check('demo-irina', '61000000-0000-0000-0000-000000000005', '{"value": "20"}');
select public.fisa_submit('demo-irina');

-- Notificările generate de istoric le marcăm ca deja „trimise” (simulat), ca în demo
-- să se vadă clar doar ce apare nou.
update public.notifications set status = 'simulat', sent_at = created_at;

-- PIN-ul modului copil pentru părinții demo: 123456 (conturile reale îl primesc pe WhatsApp)
select public.set_kid_pin(id, '123456') from public.profiles where role = 'parinte';
