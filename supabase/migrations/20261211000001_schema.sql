-- ════════════════════════════════════════════════════════════════════
-- Sigma · 0001 · Schema
-- Tabele, tipuri și view-uri. Logica (triggere) e în 0002, securitatea (RLS) în 0003,
-- funcțiile pentru fișe interactive în 0004.
-- ════════════════════════════════════════════════════════════════════

-- ── Tipuri ───────────────────────────────────────────────────────────
create type public.user_role           as enum ('admin', 'profesor', 'parinte');
create type public.subscription_kind   as enum ('sedinte', 'perioada');
create type public.attendance_status   as enum ('prezent', 'absent');
create type public.event_kind          as enum ('atelier', 'concurs', 'serbare', 'altul');
create type public.rsvp_response       as enum ('particip', 'nu_particip');
create type public.item_kind           as enum ('numeric', 'grila', 'adevarat_fals', 'completare');
create type public.notification_kind   as enum (
  'abonament_expira', 'abonament_expirat', 'reminder_plata', 'eveniment_nou',
  'fisa_noua', 'rezultat_fisa', 'absenta', 'feedback_nou'
);
create type public.notification_status as enum ('in_asteptare', 'trimis', 'simulat', 'esuat');

-- ── Oameni ───────────────────────────────────────────────────────────
-- Un profil e creat de admin (cu email + rol). Când cineva își face cont cu acel email,
-- contul de autentificare se leagă automat de profil (vezi 0002). Astfel nimeni nu își
-- poate alege singur rolul, iar adminul nu are nevoie de chei secrete în browser.
create table public.profiles (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid unique references auth.users (id) on delete set null,
  email       text not null unique check (email = lower(email)),
  role        public.user_role not null,
  full_name   text not null,
  phone       text,                       -- pentru WhatsApp, format +407...
  created_at  timestamptz not null default now()
);

create table public.children (
  id          uuid primary key default gen_random_uuid(),
  full_name   text not null,
  grade       smallint not null check (grade between 0 and 12),   -- clasa
  active      boolean not null default true,
  notes       text,
  created_at  timestamptz not null default now()
);

-- Un părinte poate avea mai mulți copii; un copil poate avea doi părinți.
create table public.child_parents (
  child_id    uuid not null references public.children (id) on delete cascade,
  parent_id   uuid not null references public.profiles (id) on delete cascade,
  primary key (child_id, parent_id)
);
create index on public.child_parents (parent_id);

-- ── Grupe ────────────────────────────────────────────────────────────
create table public.groups (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,                                      -- „Clasa a V-a – grupa 1”
  grade       smallint check (grade between 0 and 12),
  teacher_id  uuid references public.profiles (id) on delete set null,
  weekdays    smallint[] not null default '{}'                    -- 1 = luni … 7 = duminică
              check (weekdays <@ array[1,2,3,4,5,6,7]::smallint[]),
  start_time  time,
  end_time    time,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);
create index on public.groups (teacher_id);

create table public.group_members (
  group_id    uuid not null references public.groups (id) on delete cascade,
  child_id    uuid not null references public.children (id) on delete cascade,
  joined_at   date not null default current_date,
  primary key (group_id, child_id)
);
create index on public.group_members (child_id);

-- ── Abonamente ───────────────────────────────────────────────────────
-- 'sedinte' : N ședințe, consumate automat de prezențe (vezi trigger-ul din 0002).
-- 'perioada': valabil între start_date și end_date, indiferent câte ședințe.
create table public.subscriptions (
  id             uuid primary key default gen_random_uuid(),
  child_id       uuid not null references public.children (id) on delete cascade,
  group_id       uuid references public.groups (id) on delete set null,  -- null = orice grupă
  kind           public.subscription_kind not null,
  sessions_total int check (sessions_total > 0),
  sessions_used  int not null default 0 check (sessions_used >= 0),
  start_date     date not null default current_date,
  end_date       date,
  price          numeric(10,2) not null default 0 check (price >= 0),
  paid           boolean not null default false,
  paid_at        timestamptz,
  notes          text,
  created_at     timestamptz not null default now(),
  check (kind <> 'sedinte'  or sessions_total is not null),
  check (kind <> 'perioada' or end_date is not null),
  check (end_date is null or end_date >= start_date),
  check (sessions_total is null or sessions_used <= sessions_total)
);
create index on public.subscriptions (child_id);

-- ── Ședințe și prezență ──────────────────────────────────────────────
create table public.sessions (
  id          uuid primary key default gen_random_uuid(),
  group_id    uuid not null references public.groups (id) on delete cascade,
  held_on     date not null default current_date,
  topic       text,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  unique (group_id, held_on)                 -- o ședință pe zi per grupă
);

create table public.attendance (
  session_id      uuid not null references public.sessions (id) on delete cascade,
  child_id        uuid not null references public.children (id) on delete cascade,
  status          public.attendance_status not null,
  subscription_id uuid references public.subscriptions (id) on delete set null,  -- completat de trigger
  marked_by       uuid references public.profiles (id) on delete set null,
  marked_at       timestamptz not null default now(),
  primary key (session_id, child_id)
);
create index on public.attendance (child_id);
create index on public.attendance (subscription_id);

create table public.feedback (
  id          uuid primary key default gen_random_uuid(),
  child_id    uuid not null references public.children (id) on delete cascade,
  group_id    uuid references public.groups (id) on delete set null,
  session_id  uuid references public.sessions (id) on delete set null,
  author_id   uuid references public.profiles (id) on delete set null,
  body        text not null check (length(trim(body)) > 0),
  created_at  timestamptz not null default now()
);
create index on public.feedback (child_id);

-- ── Evenimente ───────────────────────────────────────────────────────
create table public.events (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  kind        public.event_kind not null default 'altul',
  description text,
  location    text,
  starts_at   timestamptz not null,
  ends_at     timestamptz,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);

create table public.event_groups (
  event_id    uuid not null references public.events (id) on delete cascade,
  group_id    uuid not null references public.groups (id) on delete cascade,
  primary key (event_id, group_id)
);
create index on public.event_groups (group_id);

create table public.event_rsvps (
  event_id     uuid not null references public.events (id) on delete cascade,
  child_id     uuid not null references public.children (id) on delete cascade,
  response     public.rsvp_response not null,
  responded_by uuid references public.profiles (id) on delete set null,
  responded_at timestamptz not null default now(),
  primary key (event_id, child_id)
);

-- ── Fișe interactive ─────────────────────────────────────────────────
create table public.worksheets (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  description text,
  chapter     text,
  grade       smallint check (grade between 0 and 12),
  author_id   uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);

-- Formatul câmpului `answer` (cheia de corectare) pe tip de exercițiu:
--   numeric       {"value": 0.8333, "tolerance": 0.001}   copilul poate scrie 5/6, 0,83 etc.
--   grila         {"index": 1}                             indexul în `options` (de la 0)
--   adevarat_fals {"value": true}
--   completare    {"accepted": ["2/3", "doua treimi"]}     comparație fără majuscule/spații
-- `prompt`, `options`, `hint`, `solution` pot conține LaTeX între $...$ (randat cu KaTeX).
-- Cheia NU ajunge niciodată în browserul copilului: corectarea se face în funcțiile din 0004.
create table public.worksheet_items (
  id           uuid primary key default gen_random_uuid(),
  worksheet_id uuid not null references public.worksheets (id) on delete cascade,
  position     int not null default 0,
  kind         public.item_kind not null,
  prompt       text not null,
  options      jsonb,
  answer       jsonb not null,
  hint         text,
  solution     text,
  points       numeric(6,2) not null default 1 check (points >= 0)
);
create index on public.worksheet_items (worksheet_id, position);

-- O fișă se trimite fie unei grupe, fie unui singur copil.
create table public.assignments (
  id           uuid primary key default gen_random_uuid(),
  worksheet_id uuid not null references public.worksheets (id) on delete cascade,
  group_id     uuid references public.groups (id) on delete cascade,
  child_id     uuid references public.children (id) on delete cascade,
  due_at       timestamptz,
  assigned_by  uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  check ((group_id is null) <> (child_id is null))
);

-- Câte un rând per copil, creat automat la atribuire. `token` e link-ul unic (/fisa/<token>)
-- trimis părintelui; copilul rezolvă fără cont.
create table public.submissions (
  id            uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments (id) on delete cascade,
  child_id      uuid not null references public.children (id) on delete cascade,
  token         text not null unique default replace(gen_random_uuid()::text, '-', ''),
  progress      jsonb not null default '{}',   -- { "<item_id>": {answer, attempts, correct, done, earned} }
  score         numeric(8,2),
  max_score     numeric(8,2),
  started_at    timestamptz,
  submitted_at  timestamptz,
  created_at    timestamptz not null default now(),
  unique (assignment_id, child_id)
);
create index on public.submissions (child_id);

-- ── Notificări (outbox) ──────────────────────────────────────────────
-- Triggerele scriu aici; aplicația le afișează și le „trimite” (link wa.me sau API real).
create table public.notifications (
  id           uuid primary key default gen_random_uuid(),
  recipient_id uuid references public.profiles (id) on delete cascade,
  phone        text,
  child_id     uuid references public.children (id) on delete set null,
  kind         public.notification_kind not null,
  message      text not null,
  link         text,                      -- cale relativă, ex. /fisa/abc123
  status       public.notification_status not null default 'in_asteptare',
  created_at   timestamptz not null default now(),
  sent_at      timestamptz
);
create index on public.notifications (status, created_at desc);
create index on public.notifications (recipient_id);

-- ── View-uri ─────────────────────────────────────────────────────────
-- security_invoker = true → view-ul respectă RLS-ul celui care îl citește.

create view public.v_subscriptions with (security_invoker = true) as
select
  s.*,
  case when s.kind = 'sedinte' then s.sessions_total - s.sessions_used end as sessions_left,
  case when s.end_date is not null then s.end_date - current_date end      as days_left,
  case
    when s.start_date > current_date then 'viitor'
    when (s.kind = 'sedinte' and s.sessions_used >= s.sessions_total)
      or (s.end_date is not null and s.end_date < current_date)        then 'expirat'
    when (s.kind = 'sedinte' and s.sessions_total - s.sessions_used <= 2)
      or (s.end_date is not null and s.end_date - current_date <= 7)   then 'expira_curand'
    else 'activ'
  end as status
from public.subscriptions s;

create view public.v_admin_dashboard with (security_invoker = true) as
select
  (select count(*) from public.children where active)                            as active_children,
  (select count(*) from public.v_subscriptions where status = 'expira_curand')   as expiring_soon,
  (select count(*) from public.v_subscriptions where status = 'expirat')         as expired,
  (select count(*) from public.subscriptions where not paid)                     as unpaid,
  (select coalesce(sum(price), 0) from public.subscriptions where not paid)      as unpaid_amount,
  (select count(*) from public.attendance
     where status = 'prezent' and subscription_id is null)                       as uncovered_attendance;

create view public.v_submissions with (security_invoker = true) as
select
  sub.id, sub.assignment_id, sub.child_id, c.full_name as child_name,
  a.worksheet_id, w.title as worksheet_title, a.group_id, a.due_at,
  sub.score, sub.max_score, sub.started_at, sub.submitted_at,
  case when sub.max_score > 0 then round(100 * sub.score / sub.max_score) end as percent
from public.submissions sub
join public.assignments a on a.id = sub.assignment_id
join public.worksheets  w on w.id = a.worksheet_id
join public.children    c on c.id = sub.child_id;
