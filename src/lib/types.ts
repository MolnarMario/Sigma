// Tipuri de domeniu, scrise de mână după supabase/migrations/0001_schema.sql.
// Când proiectul Supabase e creat, le puteți genera automat:
//   npx supabase gen types typescript --project-id <id> > src/lib/database.types.ts

export type Role = 'admin' | 'profesor' | 'parinte'
export type SubscriptionKind = 'sedinte' | 'perioada'
export type SubscriptionStatus = 'viitor' | 'activ' | 'expira_curand' | 'expirat'
export type AttendanceStatus = 'prezent' | 'absent'
export type EventKind = 'atelier' | 'concurs' | 'serbare' | 'altul'
export type RsvpResponse = 'particip' | 'nu_particip'
import type { Template } from './template'

export type ItemKind = 'numeric' | 'grila' | 'adevarat_fals' | 'completare'
export type NotificationKind =
  | 'abonament_expira' | 'abonament_expirat' | 'reminder_plata' | 'eveniment_nou'
  | 'fisa_noua' | 'rezultat_fisa' | 'absenta' | 'feedback_nou' | 'prezenta_restanta'
export type NotificationStatus = 'in_asteptare' | 'trimis' | 'simulat' | 'esuat'

type Uuid = string
type Timestamp = string // ISO
type DateOnly = string // YYYY-MM-DD

export interface Profile {
  id: Uuid
  user_id: Uuid | null
  email: string
  role: Role
  full_name: string
  phone: string | null
  created_at: Timestamp
}

export interface Child {
  id: Uuid
  full_name: string
  birth_date: DateOnly | null
  grade: number
  active: boolean
  notes: string | null
  created_at: Timestamp
}

export interface DayTime {
  start: string // HH:MM
  end: string
}

export interface Group {
  id: Uuid
  name: string
  grade: number | null
  teacher_id: Uuid | null
  weekdays: number[] // 1 = luni … 7 = duminică
  start_time: string | null // HH:MM:SS
  end_time: string | null
  /** ore proprii pe zi (cheia = ziua, 1 = luni … 7 = duminică); zilele lipsă folosesc start_time / end_time */
  day_times: Partial<Record<string, DayTime>>
  active: boolean
  created_at: Timestamp
}

export interface Subscription {
  id: Uuid
  child_id: Uuid
  group_id: Uuid | null
  kind: SubscriptionKind
  sessions_total: number | null
  sessions_used: number
  start_date: DateOnly
  end_date: DateOnly | null
  price: number
  paid: boolean
  paid_at: Timestamp | null
  notes: string | null
  created_at: Timestamp
}

/** Rând din view-ul v_subscriptions. */
export interface SubscriptionView extends Subscription {
  sessions_left: number | null
  days_left: number | null
  status: SubscriptionStatus
}

export interface Session {
  id: Uuid
  group_id: Uuid
  held_on: DateOnly
  topic: string | null
  created_by: Uuid | null
  created_at: Timestamp
}

export interface Attendance {
  session_id: Uuid
  child_id: Uuid
  status: AttendanceStatus
  subscription_id: Uuid | null // calculat de trigger, nu-l trimiteți din aplicație
  marked_by: Uuid | null
  marked_at: Timestamp
}

export interface Feedback {
  id: Uuid
  child_id: Uuid
  group_id: Uuid | null
  session_id: Uuid | null
  author_id: Uuid | null
  body: string
  created_at: Timestamp
}

export interface SigmaEvent {
  id: Uuid
  title: string
  audience: string | null
  kind: EventKind
  description: string | null
  location: string | null
  starts_at: Timestamp
  ends_at: Timestamp | null
  created_by: Uuid | null
  created_at: Timestamp
}

export interface EventRsvp {
  event_id: Uuid
  child_id: Uuid
  response: RsvpResponse
  responded_by: Uuid | null
  responded_at: Timestamp
}

export interface Worksheet {
  id: Uuid
  title: string
  description: string | null
  chapter: string | null
  subchapter: string | null
  grade: number | null
  author_id: Uuid | null
  created_at: Timestamp
}

/** Cheia de corectare, pe tip de exercițiu. */
export type AnswerKey =
  | { value: number; tolerance?: number } // numeric
  | { index: number } // grila
  | { indices: number[] } // grila cu selecție multiplă
  | { value: boolean } // adevarat_fals
  | { accepted: string[] } // completare

export interface WorksheetItem {
  id: Uuid
  worksheet_id: Uuid
  position: number
  kind: ItemKind
  prompt: string // poate conține $LaTeX$
  options: string[] | null // doar la grila
  answer: AnswerKey
  hint: string | null
  solution: string | null
  points: number
  template: Template | null // doar la exercițiile cu valori generate (variantele sunt în item_variants)
}

/** O variantă generată dintr-un șablon; elevul primește una, aleasă de baza de date. */
export interface ItemVariant {
  item_id: Uuid
  idx: number
  prompt: string
  answer: AnswerKey
  hint: string | null
  solution: string | null
}

export interface Assignment {
  id: Uuid
  worksheet_id: Uuid
  group_id: Uuid | null
  child_id: Uuid | null
  due_at: Timestamp | null
  assigned_by: Uuid | null
  same_variant: boolean // toți elevii primesc aceleași valori
  allow_retry: boolean // elevul poate relua fișa, cu alte valori
  created_at: Timestamp
}

export interface SubmissionView {
  allow_retry: boolean
  retry_in_progress: boolean
  attempt_log: { started_at: Timestamp | null; submitted_at: Timestamp; score: number; max_score: number }[]
  id: Uuid
  assignment_id: Uuid
  child_id: Uuid
  child_name: string
  worksheet_id: Uuid
  worksheet_title: string
  group_id: Uuid | null
  due_at: Timestamp | null
  score: number | null
  max_score: number | null
  started_at: Timestamp | null
  submitted_at: Timestamp | null
  percent: number | null
  attempts: number // încercări trimise; scorul e al ultimei
}

export interface Notification {
  id: Uuid
  recipient_id: Uuid | null
  phone: string | null
  child_id: Uuid | null
  kind: NotificationKind
  message: string
  link: string | null
  status: NotificationStatus
  created_at: Timestamp
  sent_at: Timestamp | null
}

export interface AdminDashboard {
  active_children: number
  expiring_soon: number
  expired: number
  unpaid: number
  unpaid_amount: number
  uncovered_attendance: number
}

// ── Fișe: ce întorc funcțiile fisa_* (supabase/migrations/0004) ──

/** Ce trimite elevul la fisa_check, pe tip de exercițiu. */
export type GivenAnswer =
  | { value: string } // numeric ("5/6", "0,83") sau completare
  | { index: number } // grila
  | { indices: number[] } // grila cu selecție multiplă
  | { value: boolean } // adevarat_fals

export interface ItemState {
  answer?: GivenAnswer
  attempts: number
  correct?: boolean
  done: boolean
  earned?: number
}

export interface FisaItem {
  multiple: boolean
  id: Uuid
  position: number
  kind: ItemKind
  prompt: string
  options: string[] | null
  points: number
  has_hint: boolean
  state: ItemState | null
  hint: string | null
  solution: string | null
}

export interface Fisa {
  title: string
  description: string | null
  child_name: string
  due_at: Timestamp | null
  started_at: Timestamp | null
  submitted_at: Timestamp | null
  score: number | null
  max_score: number | null
  attempt: number
  can_retry: boolean
  items: FisaItem[]
}

export interface FisaCheckResult extends ItemState {
  hint?: string | null
  solution?: string | null
  correct_answer?: AnswerKey | null
}

export interface FisaSubmitResult {
  score: number
  max_score: number
  already_submitted: boolean
}
