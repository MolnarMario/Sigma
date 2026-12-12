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

// ── RLS: părinte ──
await as('parinte.popescu@sigma.demo', async () => {
  const kids = await q(`select full_name from children order by 1`);
  check('Popescu vede doar Ana și Matei', kids.length === 2, kids.map((k) => k.full_name).join(', '));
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
  await q(`insert into event_rsvps (event_id, child_id, response) values ('50000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000006', 'particip')`);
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
  check('Admin vede toți elevii (7)', (await q(`select * from children`)).length === 7);
  check('Admin vede toate abonamentele (7)', (await q(`select * from subscriptions`)).length === 7);
  const p = (await q(`insert into profiles (email, role, full_name) values ('  Nou.Parinte@Sigma.demo ', 'parinte', 'Părinte Nou') returning email`))[0];
  check('email normalizat', p.email === 'nou.parinte@sigma.demo');
});

// ── clase: doar I–VIII ──
check('clasa 0 (pregătitoare) respinsă', await fails(() => q(`insert into children (full_name, grade) values ('X', 0)`)));
check('clasa IX (liceu) respinsă', await fails(() => q(`insert into children (full_name, grade) values ('X', 9)`)));
check('grupă de clasa a XII-a respinsă', await fails(() => q(`insert into groups (name, grade) values ('X', 12)`)));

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
