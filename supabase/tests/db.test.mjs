// npm run test:db — rulează migrațiile + seed-ul Sigma pe un Postgres în memorie (PGlite) care imită Supabase,
// apoi verifică consumul abonamentelor, fișele și politicile RLS.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.argv[2] ?? fileURLToPath(new URL('../..', import.meta.url));
const db = new PGlite();
const q = (sql, p) => db.query(sql, p).then((r) => r.rows);
let failures = 0;
const check = (name, ok, extra = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  → ' + extra : ''}`);
  if (!ok) failures++;
};

// ── stub Supabase ──
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema public, auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  set timezone = 'UTC';
`);

const migDir = join(root, 'supabase', 'migrations');
for (const f of readdirSync(migDir).sort()) {
  try { await db.exec(readFileSync(join(migDir, f), 'utf8')); console.log('ok   ', f); }
  catch (e) { console.log('ERR  ', f, e.message); process.exit(1); }
}
try { await db.exec(readFileSync(join(root, 'supabase', 'seed.sql'), 'utf8')); console.log('ok    seed.sql'); }
catch (e) { console.log('ERR   seed.sql', e.message); process.exit(1); }

// conturi de autentificare → trigger-ul le leagă de profiluri
await db.exec(`insert into auth.users (email) select email from public.profiles`);
check('toate profilurile legate de conturi',
  (await q(`select count(*)::int n from profiles where user_id is null`))[0].n === 0);

// ── date & consum ──
const sess = await q(`select g.name, count(*)::int n from sessions s join groups g on g.id=s.group_id group by g.name order by g.name`);
console.log('      ședințe:', sess.map((r) => `${r.name}=${r.n}`).join(', '));
const subs = Object.fromEntries((await q(
  `select c.full_name, v.sessions_used, v.sessions_left, v.status, v.paid
   from v_subscriptions v join children c on c.id=v.child_id`)).map((r) => [r.full_name, r]));
check('Ana: 6 consumate, expiră curând', subs['Ana Popescu'].sessions_used === 6 && subs['Ana Popescu'].status === 'expira_curand', JSON.stringify(subs['Ana Popescu']));
check('Sofia: 4 consumate (2 absențe)', subs['Sofia Dumitru'].sessions_used === 4, JSON.stringify(subs['Sofia Dumitru']));
check('David: 3 consumate', subs['David Stan'].sessions_used === 3);
check('Luca: expirat (4/4)', subs['Luca Georgescu'].sessions_used === 4 && subs['Luca Georgescu'].status === 'expirat');
check('Teodora: 1 consumată', subs['Teodora Stan'].sessions_used === 1);
check('Irina (perioadă): 0 consumate, activ', subs['Irina Georgescu'].sessions_used === 0 && subs['Irina Georgescu'].status === 'activ');
check('prezențele perioadă au subscription_id', (await q(
  `select count(*)::int n from attendance where status='prezent' and subscription_id is null`))[0].n === 0);

const dash = (await q(`select * from v_admin_dashboard`))[0];
console.log('      dashboard:', JSON.stringify(dash));

const notif = await q(`select kind, count(*)::int n from notifications group by kind order by kind`);
console.log('      notificări:', notif.map((r) => `${r.kind}=${r.n}`).join(', '));
const ev = await q(`select message from notifications where kind='eveniment_nou' limit 1`);
console.log('      exemplu:', ev[0]?.message);

const irina = (await q(`select score, max_score from submissions where token='demo-irina'`))[0];
check('Irina: scor 6.5 / 7', Number(irina.score) === 6.5 && Number(irina.max_score) === 7, JSON.stringify(irina));
check('token-uri demo', (await q(`select count(*)::int n from submissions where token in ('demo-ana','demo-sofia','demo-irina')`))[0].n === 3);
check('notificările de fișă au link-ul demo', (await q(
  `select count(*)::int n from notifications where kind='fisa_noua' and link like '/fisa/demo-%'`))[0].n === 3);

// ── helper: rulează ca un anumit utilizator ──
async function as(email, fn) {
  const uid = email ? (await q(`select id from auth.users where email=$1`, [email]))[0].id : '';
  await db.exec(`set role ${email ? 'authenticated' : 'anon'}`);
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid]);
  try { return await fn(); }
  finally { await db.exec(`reset role`); await db.query(`select set_config('request.jwt.claim.sub', '', false)`); }
}
const fails = async (fn) => { try { await fn(); return false; } catch { return true; } };

// ── RLS: profesor ──
await as('prof.ionescu@sigma.demo', async () => {
  const kids = await q(`select full_name from children order by 1`);
  check('Ionescu vede doar elevii din grupele ei (5)', kids.length === 5, kids.map((k) => k.full_name).join(', '));
  check('Ionescu NU vede abonamentele', (await q(`select * from subscriptions`)).length === 0);
  check('Ionescu NU vede grupa lui Marin', (await q(`select * from groups where id='30000000-0000-0000-0000-000000000002'`)).length === 0);
  check('Ionescu vede părinții elevilor ei (4)', (await q(`select * from profiles where role='parinte'`)).length === 4);

  check('Ionescu NU poate crea ședință la grupa lui Marin', await fails(() =>
    q(`insert into sessions (group_id) values ('30000000-0000-0000-0000-000000000002')`)));
  const s = (await q(`insert into sessions (group_id, topic) values ('30000000-0000-0000-0000-000000000001', 'Demo live') returning id, created_by`))[0];
  check('created_by completat automat', s.created_by === '10000000-0000-0000-0000-000000000002');
  check('Ionescu NU poate marca prezența lui David (altă grupă)', await fails(() =>
    q(`insert into attendance (session_id, child_id, status) values ($1, '20000000-0000-0000-0000-000000000004', 'prezent')`, [s.id])));
  await q(`insert into attendance (session_id, child_id, status, subscription_id) values ($1, '20000000-0000-0000-0000-000000000001', 'prezent', null)`, [s.id]);
  await q(`insert into attendance (session_id, child_id, status) values ($1, '20000000-0000-0000-0000-000000000002', 'absent')`, [s.id]);
  await q(`insert into feedback (child_id, group_id, body) values ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'Excelent azi!')`);
  check('Ionescu NU poate da feedback lui David', await fails(() =>
    q(`insert into feedback (child_id, body) values ('20000000-0000-0000-0000-000000000004', 'x')`)));
  globalThis.liveSession = s.id;
});
const anaAfter = (await q(`select sessions_used from subscriptions where child_id='20000000-0000-0000-0000-000000000001'`))[0];
check('prezența live a consumat o ședință (Ana 7/8)', anaAfter.sessions_used === 7);
const lastNotif = await q(`select kind, message, status from notifications where status='in_asteptare' order by created_at`);
console.log('      notificări noi:', lastNotif.map((n) => `[${n.kind}] ${n.message}`).join('\n                      '));

await as('prof.ionescu@sigma.demo', () => q(
  `update attendance set status='absent' where session_id=$1 and child_id='20000000-0000-0000-0000-000000000001'`, [globalThis.liveSession]));
check('prezent → absent restituie ședința (Ana 6/8)',
  (await q(`select sessions_used from subscriptions where child_id='20000000-0000-0000-0000-000000000001'`))[0].sessions_used === 6);
await as('prof.ionescu@sigma.demo', () => q(
  `update attendance set status='prezent' where session_id=$1 and child_id='20000000-0000-0000-0000-000000000001'`, [globalThis.liveSession]));
await as('prof.ionescu@sigma.demo', () => q(`delete from sessions where id=$1`, [globalThis.liveSession]));
check('ștergerea ședinței restituie ședința (Ana 6/8)',
  (await q(`select sessions_used from subscriptions where child_id='20000000-0000-0000-0000-000000000001'`))[0].sessions_used === 6);

// ── Modul profesor: aceeași listă de pe telefon, inclusiv reîncercări ──
const groupV = '30000000-0000-0000-0000-000000000001';
const ana = '20000000-0000-0000-0000-000000000001';
const sofia = '20000000-0000-0000-0000-000000000002';
const irinaId = '20000000-0000-0000-0000-000000000003';
const marks = { [ana]: 'prezent', [sofia]: 'absent', [irinaId]: 'prezent' };
const balances = () => q('select * from teacher_balances($1)', [groupV]);
const saveMarks = (rows, topic = 'Fracții') => q(
  "select save_attendance($1, (now() at time zone 'Europe/Bucharest')::date, $2, $3) as id",
  [groupV, topic, JSON.stringify(rows)]);
const absences = async () => (await q("select count(*)::int n from notifications where kind='absenta'"))[0].n;
const beforeAbsences = await absences();
await as('prof.marin@sigma.demo', async () => {
  check('Marin nu vede grupa lui Ionescu', !(await q('select id from groups where id=$1', [groupV])).length);
  check('Marin nu vede soldurile grupei lui Ionescu', !(await balances()).length);
  check('Marin nu poate salva catalogul lui Ionescu', await fails(() => saveMarks(marks)));
  check('Pachetul epuizat arată zero', (await q("select * from teacher_balances('30000000-0000-0000-0000-000000000002')"))
    .some(row => row.sessions_left === 0));
});
await as(null, async () => check('Soldurile nu sunt publice', await fails(balances)));
await as('parinte.popescu@sigma.demo', async () => check('Părintele nu vede soldurile grupei', !(await balances()).length));
await as('prof.ionescu@sigma.demo', async () => {
  const left = async () => (await balances()).find(row => row.child_id === ana).sessions_left;
  check('Ana are două ședințe rămase', await left() === 2);
  check('Irina are abonament pe perioadă', (await balances()).find(row => row.child_id === irinaId).kind === 'perioada');
  check('Listă incompletă respinsă fără consum', await fails(() => saveMarks({ [ana]: 'prezent' })) && await left() === 2);
  const [{ id }] = await saveMarks(marks);
  const [again] = await saveMarks(marks, 'Procente');
  check('Resalvarea păstrează ședința și consumă o singură dată', id === again.id && await left() === 1);
  check('Tema și toate prezențele sunt în istoric', (await q(
    "select a.status from sessions s join attendance a on a.session_id=s.id where s.id=$1 and s.topic='Procente'", [id])).length === 3);
  check('Un copil în plus anulează toate modificările', await fails(() => saveMarks({
    ...marks, [ana]: 'absent', '20000000-0000-0000-0000-000000000004': 'prezent',
  })) && await left() === 1);
  await saveMarks({ ...marks, [ana]: 'absent' });
  check('Corectura din catalog restituie ședința', await left() === 2);
  await q('delete from sessions where id=$1', [id]);
});
check('O notificare pentru fiecare absență, fără duplicate', await absences() === beforeAbsences + 2);

// ── Prezență restantă („pe datorie”): Luca are pachetul epuizat (4/4) ──
const groupVI = '30000000-0000-0000-0000-000000000002';
const david = '20000000-0000-0000-0000-000000000004';
const luca = '20000000-0000-0000-0000-000000000005';
const debtNotices = async () => q("select recipient_id, message from notifications where kind='prezenta_restanta' and child_id=$1", [luca]);
const lucaMark = async (session) => (await q('select status, subscription_id from attendance where session_id=$1 and child_id=$2', [session, luca]))[0];
const saveVI = (rows) => q("select save_attendance($1, (now() at time zone 'Europe/Bucharest')::date, 'Ecuații', $2) as id",
  [groupVI, JSON.stringify(rows)]);
const lucaDebt = async () => (await q('select * from teacher_balances($1)', [groupVI])).find(row => row.child_id === luca).debt;
const debtSession = await as('prof.marin@sigma.demo', async () => {
  const [{ id }] = await saveVI({ [david]: 'prezent', [luca]: 'prezent' });
  check('Copilul fără ședințe poate fi trecut prezent', (await lucaMark(id)).status === 'prezent');
  check('Prezența restantă nu are abonament', (await lucaMark(id)).subscription_id === null);
  check('Profesorul vede o ședință restantă în sold', await lucaDebt() === 1);
  await saveVI({ [david]: 'prezent', [luca]: 'prezent' });
  return id;
});
const notices = await debtNotices();
check('Părintele primește o notificare de prezență restantă', notices.length === 1
  && notices[0].recipient_id === '10000000-0000-0000-0000-000000000014', JSON.stringify(notices));
check('Mesajul anunță ședința neachitată', /Luca Georgescu a participat la ședința din .* nu a fost achitată/.test(notices[0]?.message ?? ''),
  notices[0]?.message);
await as('prof.marin@sigma.demo', () => saveVI({ [david]: 'prezent', [luca]: 'absent' }));
check('Restanța anulată prin absență nu consumă nimic', (await lucaMark(debtSession)).subscription_id === null
  && (await q("select sessions_used from subscriptions where child_id=$1", [luca]))[0].sessions_used === 4);
await as('prof.marin@sigma.demo', () => saveVI({ [david]: 'prezent', [luca]: 'prezent' }));
check('O nouă trecere pe prezent notifică din nou', (await debtNotices()).length === 2);
check('Dashboard-ul numără ședința restantă', (await q('select uncovered_attendance::int n from v_admin_dashboard'))[0].n === 1);

const [newPack] = await q(`insert into subscriptions (child_id, kind, sessions_total, start_date, price)
  values ($1, 'sedinte', 8, current_date + 1, 300) returning id`, [luca]);
check('Noul pachet stinge restanța', (await lucaMark(debtSession)).subscription_id === newPack.id);
check('Restanța se scade din noul pachet (1/8)', (await q('select sessions_used from subscriptions where id=$1', [newPack.id]))[0].sessions_used === 1);
check('Fără restanțe după plată', await as('prof.marin@sigma.demo', lucaDebt) === 0);
check('Stingerea nu trimite altă notificare', (await debtNotices()).length === 2);
await as('prof.marin@sigma.demo', () => saveVI({ [david]: 'prezent', [luca]: 'absent' }));
check('Absența după stingere restituie ședința în noul pachet', (await q('select sessions_used from subscriptions where id=$1', [newPack.id]))[0].sessions_used === 0);
await as('prof.marin@sigma.demo', () => saveVI({ [david]: 'prezent', [luca]: 'prezent' }));
check('Prezența nouă rămâne restantă până începe pachetul', (await lucaMark(debtSession)).subscription_id === null);
await q('update subscriptions set start_date = current_date where id=$1', [newPack.id]);
check('Mutarea începutului pachetului stinge restanța', (await lucaMark(debtSession)).subscription_id === newPack.id);
await q('delete from subscriptions where id=$1', [newPack.id]);
check('Ștergerea abonamentului lasă prezența ca restantă', (await lucaMark(debtSession))?.subscription_id === null);
const [period] = await q(`insert into subscriptions (child_id, kind, start_date, end_date, price)
  values ($1, 'perioada', current_date + 1, current_date + 30, 300) returning id`, [luca]);
check('Abonamentul pe perioadă nu acoperă restanțe dinainte', (await lucaMark(debtSession)).subscription_id === null);
await q('delete from subscriptions where id=$1', [period.id]);
await q('delete from sessions where id=$1', [debtSession]);

// ── Redeschiderea și corectarea aceluiași feedback ──
const feedbackId = await as('prof.ionescu@sigma.demo', async () => {
  const [original] = await q(`select id from feedback where child_id=$1 and group_id=$2 and author_id=me()
    order by created_at desc limit 1`, [ana, groupV]);
  check('Profesorul regăsește feedbackul salvat', !!original);
  for (const body of ['Primul text corectat', 'Ultima variantă']) {
    await q('update feedback set body=$1 where id=$2 and author_id=me() returning id', [body, original.id]);
  }
  const messages = await q('select id, body from feedback where child_id=$1 and group_id=$2 and author_id=me()', [ana, groupV]);
  check('Două corecturi păstrează același feedback și istoricul', messages.length === 2 &&
    messages.some(row => row.id === original.id && row.body === 'Ultima variantă'));
  return original.id;
});
const feedbackNotifications = () => q('select message from notifications where feedback_id=$1', [feedbackId]);
const pending = await feedbackNotifications();
check('O singură notificare cu textul corectat', pending.length === 1 && pending[0].message.includes('Ultima variantă'));
await as('prof.marin@sigma.demo', async () => {
  check('Alt profesor nu poate modifica mesajul', !(await q(
    "update feedback set body='Alt text' where id=$1 returning id", [feedbackId])).length);
});
await q("update notifications set status='trimis' where feedback_id=$1", [feedbackId]);
await as('prof.ionescu@sigma.demo', () => q("update feedback set body='Varianta finală' where id=$1", [feedbackId]));
check('O notificare deja trimisă rămâne neschimbată', (await feedbackNotifications())[0].message === pending[0].message);

// ── RLS: părinte ──
await as('parinte.popescu@sigma.demo', async () => {
  check('Părintele vede ultima variantă', (await q('select body from feedback where id=$1', [feedbackId]))[0].body === 'Varianta finală');
  const kids = await q(`select full_name from children order by 1`);
  check('Popescu vede doar Ana și Matei', kids.map(k => k.full_name).join(', ') === 'Ana Popescu, Matei Popescu');
  for (const table of ['attendance', 'v_subscriptions', 'v_submissions', 'submissions', 'event_rsvps']) {
    check(`Popescu nu vede datele Sofiei din ${table}`, (await q(
      `select 1 from ${table} where child_id='20000000-0000-0000-0000-000000000002'`)).length === 0);
  }
  check('Popescu vede 2 abonamente', (await q(`select * from v_subscriptions`)).length === 2);
  check('Popescu NU vede feedback-ul Sofiei', (await q(`select * from feedback where child_id='20000000-0000-0000-0000-000000000002'`)).length === 0);
  check('Popescu vede doar notificările lui', (await q(`select distinct recipient_id from notifications`)).every((r) => r.recipient_id === '10000000-0000-0000-0000-000000000011'));
  check('Popescu NU vede exercițiile (cheile de răspuns)', (await q(`select * from worksheet_items`)).length === 0);
  check('Popescu vede titlul fișei Anei', (await q(`select * from worksheets`)).length === 1);
  check('Popescu vede rezultatele doar pentru Ana', (await q(`select * from v_submissions`)).length === 1);
  const evs = await q(`select title from events order by starts_at`);
  check('Popescu vede evenimentele la care e invitat un elev (3)', evs.length === 3);
  check('Popescu NU poate confirma Matei la atelier (neinvitat)', await fails(() =>
    q(`insert into event_rsvps (event_id, child_id, response) values ('50000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000006', 'particip')`)));
  for (const response of ['nu_particip', 'particip']) {
    const [saved] = await q(`insert into event_rsvps (event_id, child_id, response)
      values ('50000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000006', $1)
      on conflict (event_id, child_id) do update set response=excluded.response returning response`, [response]);
    check('Popescu salvează răspunsul ' + response, saved.response === response);
  }
  check('Popescu NU poate confirma pentru Sofia', await fails(() =>
    q(`insert into event_rsvps (event_id, child_id, response) values ('50000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000002', 'particip')`)));
  check('Popescu NU își poate schimba rolul', await fails(() => q(`update profiles set role='admin' where user_id=auth.uid()`)));
  await q(`update profiles set phone='+40711111111' where user_id=auth.uid()`);
  check('Popescu NU poate marca prezențe', await fails(() =>
    q(`insert into sessions (group_id) values ('30000000-0000-0000-0000-000000000001')`)));
});
check('RSVP valid salvat cu responded_by', (await q(
  `select responded_by from event_rsvps where child_id='20000000-0000-0000-0000-000000000006'`))[0].responded_by === '10000000-0000-0000-0000-000000000011');

// ── admin ──
await as('admin@sigma.demo', async () => {
  const confirmations = await q(`select response from event_rsvps
    where event_id='50000000-0000-0000-0000-000000000002' and child_id='20000000-0000-0000-0000-000000000006'`);
  check('Admin vede confirmarea actualizată pentru Matei', confirmations.length === 1 && confirmations[0].response === 'particip');
  check('Admin vede toți elevii (7)', (await q(`select * from children`)).length === 7);
  check('Admin vede toate abonamentele (7)', (await q(`select * from subscriptions`)).length === 7);
  const p = (await q(`insert into profiles (email, role, full_name) values ('  Nou.Parinte@Sigma.demo ', 'parinte', 'Părinte Nou') returning email`))[0];
  check('email normalizat', p.email === 'nou.parinte@sigma.demo');
});

// ── clase: elevi 0–VIII, grupe doar 0–VI ──
{
  const [child] = await q(`insert into children (full_name, grade) values ('X', 0) returning id`);
  check('clasa 0 (pregătitoare) acceptată', !!child);
  await q('delete from children where id=$1', [child.id]);
  const [group] = await q(`insert into groups (name, grade) values ('X', 0) returning id`);
  check('grupă de clasa 0 acceptată', !!group);
  await q('delete from groups where id=$1', [group.id]);
}
check('clasa -1 respinsă', await fails(() => q(`insert into children (full_name, grade) values ('X', -1)`)));
check('clasa IX (liceu) respinsă', await fails(() => q(`insert into children (full_name, grade) values ('X', 9)`)));
check('grupă de clasa a VII-a respinsă', await fails(() => q(`insert into groups (name, grade) values ('X', 7)`)));
check('grupă de clasa a VIII-a respinsă', await fails(() => q(`insert into groups (name, grade) values ('X', 8)`)));

// ── orar pe zile ──
{
  const ins = (days, times) => q(`insert into groups (name, weekdays, start_time, end_time, day_times)
    values ('Orar', $1, '16:00', '17:00', $2) returning id`, [days, times]);
  const [g] = await ins('{1,3}', { 1: { start: '16:00', end: '17:30' }, 3: { start: '15:00', end: '16:00' } });
  check('ore diferite pe zile acceptate', !!g);
  const [plain] = await q(`insert into groups (name, weekdays) values ('Fără ore proprii', '{2}') returning day_times`);
  check('grupă fără ore proprii primește {}', JSON.stringify(plain.day_times) === '{}');
  await q(`delete from groups where name='Fără ore proprii'`);
  check('ore pentru o zi fără curs respinse', await fails(() => ins('{1,3}', { 2: { start: '16:00', end: '17:00' } })));
  check('sfârșit înainte de început respins', await fails(() => ins('{1}', { 1: { start: '17:00', end: '16:00' } })));
  check('oră în alt format respinsă', await fails(() => ins('{1}', { 1: { start: '4pm', end: '17:00' } })));
  check('zi lipsă din cheie respinsă', await fails(() => ins('{1}', { 8: { start: '16:00', end: '17:00' } })));
  check('day_times care nu e obiect respins', await fails(() => ins('{1}', [])));
  check('ziua scoasă din orar cu ore proprii respinsă', await fails(() =>
    q(`update groups set weekdays='{1}' where id=$1`, [g.id])));
  await q('delete from groups where id=$1', [g.id]);
  check('seed: grupa a VI-a are joia altă oră', (await q(
    `select day_times->'4'->>'start' as s from groups where id='30000000-0000-0000-0000-000000000002'`))[0].s === '15:00');
}

// ── demo admin: grupă, profesor, frați, abonamente și invitații ──
await as('admin@sigma.demo', async () => {
  const [group] = await q(`insert into groups (name, grade, weekdays, start_time, end_time)
    values ('Grupa demo', 5, '{2,4}', '12:00', '13:00') returning id`);
  const [teacher] = await q(`insert into profiles (email, role, full_name)
    values ('prof.nou@sigma.demo', 'profesor', 'Profesor Nou') returning id`);
  await q('update groups set teacher_id=$1 where id=$2', [teacher.id, group.id]);
  const [parent] = await q(`update profiles set phone='+40700000015' where email='nou.parinte@sigma.demo' returning id, phone`);
  check('telefon fără prefix respins', await fails(() => q(`update profiles set phone='0722123456' where id=$1`, [parent.id])));
  check('telefon cu spații respins', await fails(() => q(`update profiles set phone='+40 722 123 456' where id=$1`, [parent.id])));
  check('același telefon la două profiluri respins', await fails(() =>
    q(`update profiles set phone='+40700000015' where email='prof.nou@sigma.demo'`)));
  check('telefon din străinătate acceptat', (await q(
    `update profiles set phone='+393471234567' where email='prof.nou@sigma.demo' returning id`)).length === 1);
  const kids = await q(`insert into children (full_name, grade) values ('Alex Demo', 5), ('Andra Demo', 5) returning id`);
  for (const child of kids) {
    await q('insert into child_parents (child_id, parent_id) values ($1,$2)', [child.id, parent.id]);
    await q('insert into group_members (child_id, group_id) values ($1,$2)', [child.id, group.id]);
  }
  check('doi elevi, același părinte și profesor', (await q(`
    select cp.child_id from child_parents cp join group_members gm using (child_id)
    join groups g on g.id=gm.group_id where cp.parent_id=$1 and g.teacher_id=$2`, [parent.id, teacher.id])).length === 2);

  const [sub] = await q(`insert into subscriptions (child_id, group_id, kind, sessions_total, price)
    values ($1, $2, 'sedinte', 8, 320) returning id`, [kids[0].id, group.id]);
  await q(`insert into subscriptions (child_id, kind, end_date, price, paid, paid_at)
    values ($1, 'perioada', current_date+5, 200, true, now())`, [kids[1].id]);
  const [summary] = await q('select * from v_admin_dashboard');
  check('panoul include elevii, perioada scurtă și suma restantă',
    summary.active_children === dash.active_children + 2 && summary.expiring_soon === dash.expiring_soon + 1 &&
    summary.unpaid === dash.unpaid + 1 && Number(summary.unpaid_amount) === Number(dash.unpaid_amount) + 320);
  const [reminder] = await q(`insert into notifications (recipient_id, phone, child_id, kind, message, link)
    values ($1, $2, $3, 'reminder_plata', '320 lei', '/parinte') returning status`, [parent.id, parent.phone, kids[0].id]);
  check('reminder de plată în așteptare', reminder.status === 'in_asteptare');
  await q('update subscriptions set paid=true, paid_at=now() where id=$1', [sub.id]);
  const [paid] = await q('select * from v_subscriptions where id=$1', [sub.id]);
  check('plata păstrează cele opt ședințe', paid.paid && paid.paid_at && paid.sessions_left === 8);
  await q('update subscriptions set paid=false, paid_at=null where id=$1', [sub.id]);
  check('anularea plății restabilește soldul', (await q('select unpaid_amount from v_admin_dashboard'))[0].unpaid_amount === summary.unpaid_amount);

  const [event] = await q(`insert into events (title, kind, starts_at) values ('Atelier demo', 'atelier', now()) returning id`);
  await q('insert into event_groups (event_id,group_id) values ($1,$2)', [event.id, group.id]);
  check('invitație pentru fiecare elev', (await q(`select child_id from notifications
    where recipient_id=$1 and kind='eveniment_nou' and link=$2`, [parent.id, '/parinte/evenimente/' + event.id])).length === 2);
  await q('delete from group_members where child_id=$1 and group_id=$2', [kids[1].id, group.id]);
  check('scoaterea din grupă păstrează familia', (await q('select * from child_parents where parent_id=$1', [parent.id])).length === 2);
});

// ── anonim (elevul cu link) ──
await as(null, async () => {
  check('anonim NU vede elevi', (await q(`select * from children`)).length === 0);
  check('anonim NU vede itemii', (await q(`select * from worksheet_items`)).length === 0);
  const f = (await q(`select fisa_get('demo-ana') f`))[0].f;
  check('fisa_get merge anonim', f?.items?.length === 5, f?.title);
  check('fisa_get NU conține răspunsurile', !JSON.stringify(f).includes('"answer"') && !JSON.stringify(f).includes('accepted'));
  const r1 = (await q(`select fisa_check('demo-ana', '61000000-0000-0000-0000-000000000001', '{"value":"0,5"}') r`))[0].r;
  check('greșit la prima → indiciu, fără soluție', r1.correct === false && r1.hint && !r1.solution, JSON.stringify(r1));
  const r2 = (await q(`select fisa_check('demo-ana', '61000000-0000-0000-0000-000000000001', '{"value":"5/6"}') r`))[0].r;
  check('corect a doua oară → jumătate de punctaj + soluție', r2.correct && Number(r2.earned) === 1 && r2.solution, JSON.stringify(r2));
  for (const [typed, keyboard] of [
    ['x\\leq y', 'x\\le y'], ['x\\geq 3', 'x\\ge 3'], ['x\\neq 2', 'x\\ne 2'], ['2\\div 3', '2/3'],
  ]) {
    const [result] = await q("select check_item_answer('completare', $1, $2) ok",
      [JSON.stringify({ accepted: [typed] }), JSON.stringify({ value: keyboard })]);
    check('completare: ' + typed + ' = ' + keyboard, result.ok);
  }
  const [distinct] = await q('select completion_text($1) <> completion_text($2) ok', ['\\divergence', '/ergence']);
  check('completare: păstrează comenzile mai lungi', distinct.ok);

  const latex = (await q(String.raw`select
    check_item_answer('completare', '{"accepted":["2/3"]}', '{"value":"\\frac{2}{3}"}') fraction,
    check_item_answer('completare', '{"accepted":["$\\dfrac{2}{3}$"]}', '{"value":"2 / 3"}') reverse,
    check_item_answer('completare', '{"accepted":["2/3"]}', '{"value":"\\frac{4}{6}"}') unsimplified,
    check_item_answer('completare', '{"accepted":["x^2"]}', '{"value":"x^{2}"}') power`))[0];
  check('completare: MathLive / LaTeX', latex.fraction && latex.reverse && latex.power && !latex.unsimplified);

  const r3 = (await q(`select fisa_check('demo-ana', '61000000-0000-0000-0000-000000000004', '{"value":"2 / 3"}') r`))[0].r;
  check('completare: „2 / 3” acceptat', r3.correct === true);
  const r4 = (await q(`select fisa_check('demo-ana', '61000000-0000-0000-0000-000000000002', '{"index":"abc"}') r`))[0].r;
  check('răspuns în format invalid = greșit, nu eroare', r4.correct === false);
  check('token invalid → eroare', await fails(() => q(`select fisa_check('nu-exista', '61000000-0000-0000-0000-000000000001', '{"value":1}')`)));
  const sub = (await q(`select fisa_submit('demo-ana') r`))[0].r;
  check('fisa_submit calculează scorul', Number(sub.max_score) === 7, JSON.stringify(sub));
  check('după trimitere nu se mai poate răspunde', await fails(() =>
    q(`select fisa_check('demo-ana', '61000000-0000-0000-0000-000000000003', '{"value":true}')`)));
  check('anonim NU poate apela notify_parents', await fails(() =>
    q(`select notify_parents('20000000-0000-0000-0000-000000000001', 'absenta', 'spam')`)));
});

// ── profesor asignează fișă unui elev ──
await as('prof.marin@sigma.demo', async () => {
  check('Marin vede fișa din bibliotecă', (await q(`select * from worksheets`)).length === 1);
  await q(`insert into assignments (worksheet_id, child_id) values ('60000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000004')`);
  check('Marin NU poate asigna fișa Anei', await fails(() =>
    q(`insert into assignments (worksheet_id, child_id) values ('60000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001')`)));
  check('Marin NU poate modifica fișa Ionescu', (await q(`update worksheets set title='hack' returning id`)).length === 0);
  check('Marin vede doar submisia lui David', (await q(`select * from submissions`)).length === 1);
});

// ── Copiii mei și activități organizate de profesor ──
const davidId = '20000000-0000-0000-0000-000000000004';
const createEvent = children => q(`select teacher_event(p_children => $1::uuid[], p_title => 'Origami',
  p_start => current_date + time '15:30' + interval '2 days', p_minutes => 90,
  p_audience => 'Clasa a V-a', p_location => 'Sala 1', p_description => 'Triunghiuri') id`, [children]);
const addGuests = (id, children) => q('select teacher_event($1::uuid[], $2::uuid)', [children, id]);
const activityId = await as('prof.ionescu@sigma.demo', async () => {
  const [child] = await q('select birth_date from children where id=$1', [ana]);
  check('Data nașterii este disponibilă pentru calculul vârstei', !!child.birth_date);
  const [personal] = await q("insert into feedback(child_id,body) values ($1,'Individual') returning id", [ana]);
  await q("update feedback set body='Progres' where id=$1 and group_id is null", [personal.id]);
  check('Feedbackul individual rămâne separat de cel de la grupă', (await q(
    'select body from feedback where child_id=$1 and author_id=me() and group_id is null', [ana]))[0].body === 'Progres'
    && (await q('select body from feedback where id=$1', [feedbackId]))[0].body === 'Varianta finală');
  check('Evenimentul cere invitați', await fails(() => createEvent([])));
  check('Nu se pot invita copii de la alt profesor', await fails(() => createEvent([ana, davidId])));
  check('O invitație respinsă nu lasă eveniment parțial', !(await q("select id from events where title='Origami'")).length);
  check('Data din trecut este respinsă', await fails(() =>
    q("select teacher_event(array[$1::uuid], p_title=>'Vechi', p_start=>timestamp '2020-01-01')", [ana])));
  const [{ id }] = await createEvent([ana, ana]);
  const [event] = await q(`select audience, created_by=me() as mine,
    to_char(starts_at at time zone 'Europe/Bucharest','HH24:MI') as local_time,
    ends_at-starts_at = interval '90 minutes' as duration from events where id=$1`, [id]);
  check('Profesorul vede activitatea, ora locală, durata și publicul', event.mine && event.local_time === '15:30'
    && event.duration && event.audience === 'Clasa a V-a');
  await addGuests(id, [ana, irinaId]);
  check('Completarea listei nu dublează invitații', (await q('select * from event_children where event_id=$1', [id])).length === 2);
  return id;
});
check('O notificare pentru fiecare familie invitată', (await q(
  "select * from notifications where kind='eveniment_nou' and link=$1", ['/parinte/evenimente/' + activityId])).length === 2);
await as('prof.marin@sigma.demo', async () => {
  check('Marin nu vede evenimentul creat de Ionescu', !(await q('select id from events where id=$1', [activityId])).length);
  check('Marin nu poate completa lista lui Ionescu', await fails(() => addGuests(activityId, [davidId])));
});
await as('parinte.dumitru@sigma.demo', async () => {
  check('Alt copil din aceeași grupă nu primește automat invitația', !(await q('select id from events where id=$1', [activityId])).length);
  check('Părinții nu pot organiza activități ca profesori', await fails(() => createEvent([sofia])));
});
await as('parinte.popescu@sigma.demo', async () => {
  check('Familia vede activitatea și numai invitația proprie', (await q('select id from events where id=$1', [activityId])).length === 1
    && (await q('select * from event_children where event_id=$1', [activityId])).length === 1);
  await q("insert into event_rsvps(event_id,child_id,response) values ($1,$2,'particip')", [activityId, ana]);
});
await as('prof.ionescu@sigma.demo', async () => check('Profesorul vede confirmarea părintelui', (await q(
  'select response from event_rsvps where event_id=$1 and child_id=$2', [activityId, ana]))[0].response === 'particip'));

// ── ștergerea evenimentelor: autorul (profesor) și adminul ──
const eventExists = id => q('select id from events where id=$1', [id]).then(r => r.length === 1);
await as('prof.marin@sigma.demo', async () => {
  await q('delete from events where id=$1', [activityId]);
});
await as('parinte.popescu@sigma.demo', async () => {
  await q('delete from events where id=$1', [activityId]);
});
check('Alt profesor sau părintele nu pot șterge evenimentul', await eventExists(activityId));
await q("update notifications set status='trimis' where id=(select id from notifications where link=$1 limit 1)",
  ['/parinte/evenimente/' + activityId]);
await as('prof.ionescu@sigma.demo', async () => {
  const [seedEvent] = await q("select id from events where created_by is distinct from me() limit 1");
  if (seedEvent) {
    await q('delete from events where id=$1', [seedEvent.id]);
    check('Profesorul nu șterge evenimentele organizate de alții', await eventExists(seedEvent.id));
  }
  const deleted = await q('delete from events where id=$1 returning id', [activityId]);
  check('Profesorul își șterge propriul eveniment', deleted.length === 1);
});
check('Ștergerea elimină invitațiile și confirmările', !(await eventExists(activityId))
  && !(await q('select 1 from event_children where event_id=$1', [activityId])).length
  && !(await q('select 1 from event_rsvps where event_id=$1', [activityId])).length);
const leftovers = await q('select status from notifications where link=$1', ['/parinte/evenimente/' + activityId]);
check('Invitațiile netrimise nu mai pleacă, cele trimise rămân în istoric',
  leftovers.length === 1 && leftovers[0].status === 'trimis', JSON.stringify(leftovers));
await as('admin@sigma.demo', async () => {
  const [seedEvent] = await q('select id from events order by starts_at limit 1');
  const deleted = await q('delete from events where id=$1 returning id', [seedEvent.id]);
  check('Adminul poate șterge orice eveniment', deleted.length === 1);
});

// ── fișe de antrenament: valori generate, aceleași valori pentru toți, reluare, duplicare ──
const sheet1 = '60000000-0000-0000-0000-000000000001';
const variants = [3, 4, 5].map((a) => ({ prompt: `${a} + 2 = ?`, answer: { value: a + 2, tolerance: 0 }, hint: `Numără de la ${a}.`, solution: `${a} + 2 = ${a + 2}` }));
const templItem = { worksheet_id: sheet1, kind: 'numeric', position: 6, prompt: '[[a]] + 2 = ?', options: null,
  answer: variants[0].answer, hint: 'Numără de la [[a]].', solution: '[[a]] + 2 = [[a + 2]]', points: 1,
  template: { vars: [{ name: 'a', min: 3, max: 5, step: 1 }], derived: '', conditions: '', answer: 'a + 2' } };
const templId = await as('prof.ionescu@sigma.demo', async () => {
  const [{ id }] = await q(`select save_worksheet_item(null, $1, $2) id`, [templItem, JSON.stringify(variants)]);
  check('save_worksheet_item salvează exercițiul și variantele', (await q('select * from item_variants where item_id=$1', [id])).length === 3
    && !!(await q('select template from worksheet_items where id=$1', [id]))[0].template);
  check('variantele doar la exercițiile numerice', await fails(() =>
    q(`select save_worksheet_item(null, $1, $2)`, [{ ...templItem, kind: 'grila', options: ['a', 'b'] }, JSON.stringify(variants)])));
  check('fiecare variantă are nevoie de răspuns numeric', await fails(() =>
    q(`select save_worksheet_item(null, $1, $2)`, [templItem, JSON.stringify([{ prompt: 'x', answer: { value: 'x' } }])])));
  return id;
});
await as('prof.marin@sigma.demo', async () => {
  check('Marin NU poate modifica exercițiul lui Ionescu', await fails(() => q(`select save_worksheet_item($1, $2, '[]')`, [templId, templItem])));
  check('Marin NU poate scrie variante la fișa lui Ionescu', await fails(() =>
    q(`insert into item_variants (item_id, idx, prompt, answer) values ($1, 9, 'x', '{"value":1}')`, [templId])));
  check('Marin vede variantele din bibliotecă', (await q('select * from item_variants where item_id=$1', [templId])).length === 3);
});
const sofiaSeed = (await q(`select seed from submissions where token='demo-sofia'`))[0].seed;
const sofiaVar = (await q(`select * from item_variant($1, $2)`, [templId, sofiaSeed]))[0];
await as(null, async () => {
  check('anonim NU vede variantele', (await q('select * from item_variants')).length === 0);
  check('anonim NU poate apela item_variant / save_worksheet_item', await fails(() => q(`select * from item_variant($1, 1)`, [templId]))
    && await fails(() => q(`select save_worksheet_item(null, $1, '[]')`, [templItem])));
  const f = (await q(`select fisa_get('demo-sofia') f`))[0].f;
  const it = f.items.find((i) => i.id === templId);
  check('elevul vede varianta lui, nu șablonul', it.prompt === sofiaVar.prompt && !JSON.stringify(f).includes('[['), it.prompt);
  check('fisa_get spune dacă fișa se poate relua', f.can_retry === false && f.attempt === 1);
  const wrong = (await q(`select fisa_check('demo-sofia', $1, '{"value":"999"}') r`, [templId]))[0].r;
  check('indiciul vine din variantă', wrong.correct === false && wrong.hint === sofiaVar.hint, JSON.stringify(wrong));
  const right = (await q(`select fisa_check('demo-sofia', $1, $2) r`, [templId, { value: String(sofiaVar.answer.value) }]))[0].r;
  check('corectarea folosește cheia variantei', right.correct === true && right.solution === sofiaVar.solution
    && right.correct_answer.value === sofiaVar.answer.value, JSON.stringify(right));
  check('fișa fără reluare permisă nu se poate relua', await fails(() => q(`select fisa_retry('demo-irina')`)));
});

// Valori diferite pentru fiecare elev vs. aceleași valori pentru toți
const group5 = '30000000-0000-0000-0000-000000000001';
const [same, practice] = await as('prof.ionescu@sigma.demo', async () => [
  (await q(`insert into assignments (worksheet_id, group_id, same_variant) values ($1, $2, true) returning id`, [sheet1, group5]))[0].id,
  (await q(`insert into assignments (worksheet_id, group_id, allow_retry) values ($1, $2, true) returning id`, [sheet1, group5]))[0].id,
]);
check('aceleași valori pentru toți: un singur seed pe atribuire',
  new Set((await q('select seed from submissions where assignment_id=$1', [same])).map((r) => r.seed)).size === 1);
check('implicit fiecare elev are seed-ul lui',
  new Set((await q('select seed from submissions where assignment_id=$1', [practice])).map((r) => r.seed)).size === 3);

const [anaPractice] = await q(`select s.token from submissions s where s.assignment_id=$1 and s.child_id='20000000-0000-0000-0000-000000000001'`, [practice]);
await as(null, async () => {
  const token = anaPractice.token;
  check('nu se reia o fișă netrimisă', await fails(() => q(`select fisa_retry($1)`, [token])));
  const wrongAttempt = async () => (await q(`select fisa_check($1, $2, '{"value":"999"}') r`, [token, templId]))[0].r;
  const wrong = await wrongAttempt();
  check('antrenament: prima încercare nu dezvăluie indicii sau cheia', !wrong.done && !wrong.hint && !wrong.solution && !wrong.correct_answer);
  for (const result of [await wrongAttempt(), await wrongAttempt()]) {
    check('antrenament: verificarea repetată întoarce doar starea', result.done && Object.keys(result).sort().join() === 'attempts,done');
  }
  await q(`select fisa_check($1, '61000000-0000-0000-0000-000000000005', '{"value":"20"}')`, [token]);
  const hidden = async () => {
    const sheet = (await q('select fisa_get($1) f', [token]))[0].f;
    return sheet.items.every(i => !i.hint && !i.solution && !i.correct_answer &&
      (!i.state || Object.keys(i.state).sort().join() === 'attempts,done'));
  };
  check('antrenament: reîncărcarea ascunde și răspunsurile corecte', await hidden());
  const first = (await q(`select fisa_submit($1) r`, [token]))[0].r;
  check('antrenament: după trimitere soluțiile rămân ascunse', await hidden());
  const retry = (await q(`select fisa_retry($1) r`, [token]))[0].r;
  const f = (await q(`select fisa_get($1) f`, [token]))[0].f;
  check('reluarea golește progresul și numără încercarea', retry.attempt === 2 && f.attempt === 2 && f.submitted_at === null
    && f.items.every((i) => i.state === null), JSON.stringify(retry));
  check('după reluare se poate răspunde din nou', !(await fails(() =>
    q(`select fisa_check($1, '61000000-0000-0000-0000-000000000005', '{"value":"0"}')`, [token]))));
  globalThis.firstScore = Number(first.score);
});
await as('prof.ionescu@sigma.demo', async () => {
  const [row] = await q(`select v.score, v.attempts, v.attempt_log, v.retry_in_progress, s.history from v_submissions v join submissions s using (id)
    where v.assignment_id=$1 and v.child_id='20000000-0000-0000-0000-000000000001'`, [practice]);
  check('profesorul vede scorul încercării trimise și istoricul', Number(row.score) === globalThis.firstScore
    && row.attempts === 1 && row.history.length === 1 && row.attempt_log.length === 1 && row.retry_in_progress, JSON.stringify(row));
});

await as(null, async () => {
  await q(`select fisa_check($1, '61000000-0000-0000-0000-000000000005', '{"value":"0"}')`, [anaPractice.token]);
  await q('select fisa_submit($1)', [anaPractice.token]);
  await q('select fisa_submit($1)', [anaPractice.token]);
});
for (const user of ['prof.ionescu@sigma.demo', 'parinte.popescu@sigma.demo']) {
  await as(user, async () => {
    const [row] = await q('select * from v_submissions where assignment_id=$1 and child_id=$2', [practice, ana]);
    check(user + ' vede ambele trimiteri în ordine, fără duplicate', row.allow_retry && !row.retry_in_progress
      && row.attempts === 2 && Number(row.score) === 0 && row.attempt_log.length === 2
      && row.attempt_log[0].score === globalThis.firstScore && globalThis.firstScore > 0
      && row.attempt_log[1].score === 0 && row.attempt_log.every(a => a.submitted_at && a.max_score > 0));
  });
}

// Biblioteca: subcapitol și duplicare
await as('prof.marin@sigma.demo', async () => {
  const [{ id }] = await q(`select duplicate_worksheet($1) id`, [sheet1]);
  const [copy] = await q(`select title, author_id from worksheets where id=$1`, [id]);
  check('duplicarea creează o fișă proprie', copy.title.endsWith('(copie)') && copy.author_id === '10000000-0000-0000-0000-000000000003');
  const items = await q(`select id, template from worksheet_items where worksheet_id=$1`, [id]);
  check('duplicarea copiază exercițiile și variantele', items.length === 6 && (await q(
    `select count(*)::int n from item_variants v join worksheet_items wi on wi.id=v.item_id where wi.worksheet_id=$1`, [id]))[0].n === 3);
  check('copia se poate modifica', (await q(`update worksheets set subchapter='Metoda figurativă' where id=$1 returning id`, [id])).length === 1);
  check('originalul rămâne neatins', (await q(`select subchapter from worksheets where id=$1`, [sheet1]))[0].subchapter === null);
});

// ── încercările de login (doar serverul le vede) ──
const claims = [];
for (let i = 0; i < 6; i++) claims.push((await q(`select claim_login_attempt('+40700000002') as ok`))[0].ok);
check('limita de login: 5 încercări permise, a 6-a refuzată', claims.join() === 'true,true,true,true,true,false', claims.join());
await as(null, async () => {
  check('anon NU vede încercările de login', await fails(() => q(`select * from login_attempts`)));
  check('anon NU poate rezerva încercări', await fails(() => q(`select claim_login_attempt('+40700000002')`)));
});
await as('admin@sigma.demo', async () => {
  check('nici adminul din browser NU vede încercările de login', await fails(() => q(`select * from login_attempts`)));
});

// Single and multiple choice questions use the same worksheet and scoring RPCs.
const choiceId = '61000000-0000-0000-0000-000000000002';
const updateChoice = (options, answer) => q(
  'update worksheet_items set options=$1, answer=$2 where id=$3 returning id',
  [JSON.stringify(options), JSON.stringify(answer), choiceId]);
const five = ['A', 'B', 'C', 'D', 'E'];
await as('prof.ionescu@sigma.demo', async () => {
  check('grilă: acceptă cinci variante', (await updateChoice(five, { indices: [1, 4] })).length === 1);
  check('grilă: maximum cinci variante', await fails(() => updateChoice([...five, 'F'], { index: 0 })));
  for (const key of [{ indices: [1] }, { indices: [1, 1] }, { indices: [1, 5] }, { index: 5 }, { index: 0, indices: [1, 2] }]) {
    check('grilă: respinge cheia ' + JSON.stringify(key), await fails(() => updateChoice(five, key)));
  }
  check('completare: maximum cinci răspunsuri', await fails(() =>
    q("update worksheet_items set answer=$1 where kind='completare'", [JSON.stringify({ accepted: [...five, 'F'] })])));
});
await as(null, async () => {
  const readChoice = async () => (await q("select fisa_get('demo-sofia') f"))[0].f.items.find(i => i.id === choiceId);
  const item = await readChoice();
  check('elevul vede modul multiplu fără cheie', item.multiple && !('answer' in item) && !('indices' in item));
  const attempt = async indices => (await q("select fisa_check('demo-sofia', $1, $2) r",
    [choiceId, JSON.stringify({ indices })]))[0].r;
  check('grilă: o opțiune greșită în plus', !(await attempt([1, 2, 4])).correct);
  check('grilă: selecția se păstrează la reluare', (await readChoice()).state.answer.indices.join() === '1,2,4');
  const retry = await attempt([4, 1]);
  check('grilă: ordine liberă și jumătate de punctaj la reîncercare', retry.correct && retry.earned === 0.5);
  for (const indices of [[1], [1, 1], [1, 4, 4], []]) {
    const [result] = await q("select check_item_answer('grila', $1, $2) ok",
      [JSON.stringify({ indices: [1, 4] }), JSON.stringify({ indices })]);
    check('grilă: respinge selecția ' + JSON.stringify(indices), result.ok === false);
  }
  const [single] = await q("select check_item_answer('grila', $1, $1) ok", [JSON.stringify({ index: 2 })]);
  check('grilă: compatibilitate cu selecția unică', single.ok);
});

console.log(failures ? `\n${failures} TESTE PICATE` : '\nTOATE TESTELE AU TRECUT');
process.exit(failures ? 1 : 0);
