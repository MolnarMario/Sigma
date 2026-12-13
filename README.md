# Σigma

> Suma tuturor problemelor administrative, rezolvată.

Platformă de gestiune educațională pentru **Mate Interactiva** (Code & Cookies 2026): grupe, abonamente,
prezențe cu consum automat, fișe interactive cu LaTeX, evenimente și notificări WhatsApp pentru părinți.

**Stack:** React + Vite + TypeScript + Tailwind · Supabase (Postgres, Auth, RLS) · KaTeX · Vercel

## 🌐 Live: **https://sigma-bay-omega.vercel.app**

Totul e deja configurat: Supabase `sigma` (Frankfurt, ref `eveuprlintfxqnczurrx`) cu migrațiile, seed-ul și
conturile demo, plus proiectul Vercel `sigma` legat de acest repo.

**Pentru un coleg nou din echipă:** `npm install`, apoi `npx vercel link --project sigma` și
`npx vercel env pull .env.local`, apoi `npm run dev`. Gata, lucrează pe aceeași bază de date.

---

## Pornire de la zero (alt proiect Supabase, ≈10 minute)

### 1. Supabase
1. Creați un proiect gratuit pe [supabase.com](https://supabase.com) (regiune: Frankfurt, `eu-central-1`).
2. **Authentication → Sign In / Providers**: dezactivați *Allow new users to sign up*. Conturile le creează
   doar adminul din aplicație (deja confirmate), deci nu e nevoie de emailuri de confirmare.
3. Rulați SQL-ul, în ordine. Alegeți **una** dintre variante:
   - **Fără CLI:** `npm run db:bundle`, deschideți `supabase/_bundle.sql`, copiați tot în
     **SQL Editor → New query → Run**.
   - **Cu CLI:** `npx supabase link --project-ref <ref>`, apoi `npx supabase db push`, apoi rulați
     `supabase/seed.sql` în SQL Editor.

### 2. Local
```bash
npm install
cp .env.example .env.local      # completați URL + cheile din Project Settings → API Keys
npm run demo:users              # creează conturile demo (parola: sigma2026)
npm run dev                     # http://localhost:5173
```
Pagina principală trebuie să arate „✓ Conectat. Fișa demo «Fracții – recapitulare»…”.

### 3. Vercel
1. [vercel.com/new](https://vercel.com/new), apoi importați repo-ul de GitHub (Vercel detectează singur Vite).
2. **Environment Variables:** `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` și `SUPABASE_SECRET_KEY`.
   Cheia secretă e citită doar de funcția `api/account.ts` (pe server), niciodată de browser.
3. Deploy. De acum, fiecare push pe `main` se publică automat, iar fiecare PR primește un link de preview.
4. În Supabase → **Authentication → URL Configuration**, puneți domeniul Vercel la *Site URL*.

---

## Conturi demo

| Email | Rol | Vede |
|---|---|---|
| `admin@sigma.demo` | Admin | tot |
| `prof.ionescu@sigma.demo` | Profesor | Clasa a V-a – grupa 1, Clasa a IV-a – grupa 1 |
| `prof.marin@sigma.demo` | Profesor | Clasa a VI-a – grupa 1 |
| `parinte.popescu@sigma.demo` | Părinte | Ana (V) și Matei (IV) |
| `parinte.dumitru@sigma.demo` | Părinte | Sofia (V), abonament neachitat |
| `parinte.stan@sigma.demo` | Părinte | David (VI) și Teodora (IV) |
| `parinte.georgescu@sigma.demo` | Părinte | Irina (V) și Luca (VI), abonament expirat |

Parola: `sigma2026`. Fișe demo fără cont: `/fisa/demo-ana`, `/fisa/demo-sofia`, `/fisa/demo-irina` (rezolvată deja).

> Pentru demo-ul live cu WhatsApp, puneți numerele voastre reale la `phone` în tabelul `profiles`.

---

## Cum funcționează (deciziile importante)

**Securitatea stă în baza de date (RLS).** Fiecare tabel are politici care spun cine ce vede
(`supabase/migrations/…_rls.sql`). Frontend-ul folosește doar cheia publică; chiar dacă cineva modifică
JavaScript-ul, un profesor tot nu poate citi altă grupă, iar un părinte tot nu poate citi alt elev.

**Conturile le face adminul.** La „Profesor nou” / „Părinte nou”, adminul alege o parolă (sau o generează),
iar `api/account.ts` creează contul deja confirmat. Fără înregistrare liberă și fără emailuri: datele de
intrare se trimit pe WhatsApp, iar „Resetează parola” din listă înlocuiește „am uitat parola”. Login-ul
merge cu emailul sau cu telefonul din profil; pentru telefon, serverul caută contul și întoarce sesiunea
doar dacă parola e corectă, deci nu se poate afla emailul cuiva după telefon. Login-ul cu telefon are o limită de
5 încercări / 15 minute pe număr (migrația `login_attempts`; fără ea, login-ul cu telefon e refuzat). Contul se leagă de profil
prin trigger-ul `handle_new_auth_user`; nimeni nu își poate alege singur rolul. Elevii nu au cont.

**Consumul abonamentului e un trigger** (`attendance_consume`). Profesorul inserează în `attendance`
`{session_id, child_id, status}` și atât. Baza de date:
- la „prezent” consumă o ședință (abonamentul specific grupei are prioritate, apoi cel mai vechi);
- la „prezent → absent” sau la ștergere restituie ședința;
- când rămân 2, 1 sau 0 ședințe trimite notificare părinților; la absență, la fel;
- fără nicio ședință disponibilă, copilul tot poate fi trecut prezent: prezența rămâne **restantă**
  (`subscription_id` gol), părinții primesc o notificare `prezenta_restanta`, iar următorul abonament
  adăugat stinge automat restanțele, cele mai vechi primele (migrația `prezenta_restanta`).

**Fișele se rezolvă fără cont.** La atribuire, fiecare elev primește un link unic `/fisa/<token>`, trimis
părintelui. Profesorul alege o singură trimitere (implicit) sau completări multiple. La fiecare
exercițiu, primul răspuns corect valorează 100%, iar un răspuns corect la a doua încercare valorează 50%.
La o singură trimitere, elevul poate vedea indiciul și apoi soluția. Pentru completări multiple,
`fisa_get` și `fisa_check` ascund indiciile, soluțiile, cheile și punctajele pe exercițiu.
`fisa_submit` afișează scorul total. Elevul poate relua fișa prin `fisa_retry` de cel mult 50 de ori.
Profesorul și părintele văd fiecare trimitere în `v_submissions.attempt_log` după aplicarea
migrației `20261212000061_istoric_fise.sql`.

**Notificările merg printr-un outbox.** Triggerele scriu în `notifications`. Aplicația le afișează și le
„trimite” cu un link `wa.me` (vezi `src/lib/whatsapp.ts`). Trecerea la WhatsApp Cloud API ar schimba doar
cine golește outbox-ul.

## Folosire din frontend

```ts
import { supabase } from './lib/supabase'

// profesorul marchează prezența (consumul se face singur)
const { data: s } = await supabase.from('sessions')
  .upsert({ group_id, held_on: today }, { onConflict: 'group_id,held_on' }).select().single()
await supabase.from('attendance').upsert({ session_id: s.id, child_id, status: 'prezent' })

// dashboard admin
const { data } = await supabase.from('v_admin_dashboard').select().single()

// elevul rezolvă o fișă
await supabase.rpc('fisa_check', { p_token, p_item: itemId, p_answer: { value: '5/6' } })
```

Tipurile sunt în `src/lib/types.ts`. Formulele se randează cu `<Tex>{'$\\dfrac{1}{2}$'}</Tex>`.

## Scripturi

| Comandă | Ce face |
|---|---|
| `npm run dev` | server local |
| `npm run build` | build de producție |
| `npm run test:db` | rulează migrațiile + seed pe un Postgres în memorie (PGlite) și verifică ~60 de reguli: consum, fișe, acces pe roluri. Rulați-l după orice modificare de SQL! |
| `npm run db:bundle` | un singur fișier SQL pentru SQL Editor |
| `npm run demo:users` | creează conturile demo în Supabase |

## Structură

```
supabase/
  migrations/
    …0001_schema.sql   tabele, tipuri, view-uri (v_subscriptions, v_admin_dashboard, v_submissions)
    …0002_logic.sql    helperi rol, legare conturi, consum abonamente, notificări
    …0003_rls.sql      politicile de acces
    …0004_fise.sql     corectare fișe (fisa_get / fisa_check / fisa_submit)
  seed.sql             date fictive relative la data curentă
  tests/db.test.mjs    teste
src/
  lib/supabase.ts      clientul
  lib/types.ts         tipurile de domeniu
  lib/whatsapp.ts      link-uri wa.me
  lib/auth.ts          useAuth(), ROLE_HOME, erori de login în română
  lib/query.ts         useQuery / useMutation peste Supabase
  lib/toast.ts         useToast()
  components/ui.tsx    Button, Card, Table, Modal, Badge, EmptyState, Input… (folosiți-le peste tot)
  components/          AuthProvider, RequireRole, RoleLayout, Tex (text + LaTeX)
  pages/<rol>/<Rol>Area.tsx   meniul și subrutele fiecărei zone; aici adăugați paginile
```

## Faze

Planul detaliat, cu sarcini, criterii de acceptare și scriptul demo-ului: **[docs/FAZE.md](docs/FAZE.md)**

- [x] **0. Setup:** schema, RLS, triggere, seed, scaffold, teste
- [x] **1. Fundația:** login, rutare pe rol, layout, componente comune
- [x] **2. Admin:** panou, elevi și părinți, profesori, grupe, abonamente, plăți și evenimente
- [ ] **3. Profesor:** prezență rapidă, feedback
- [x] **4. Părinte:** situație elev, confirmare evenimente
- [ ] **5. Fișe interactive:** editor, rezolvare, scoruri
- [ ] **6. Notificări + finisare:** outbox WhatsApp, scriptul demo-ului

### Verificare manuală pentru modulul Părinte

1. Intră cu `parinte.popescu@sigma.demo`. În „Copiii mei” apar doar Ana și Matei. Verifică abonamentul și feedback-ul Anei, apoi selectează-l pe Matei. Sofia Dumitru nu trebuie să apară în datele familiei.
2. Deschide o invitație din „Notificările mele”. Verifică numele elevului invitat, alege „Nu particip”, apoi „Particip”. Reîncarcă pagina și verifică dacă s-a păstrat ultimul răspuns.
3. Intră cu `admin@sigma.demo` și deschide „Evenimente” → „Vezi confirmările” pentru același eveniment. Elevul trebuie să apară o singură dată, cu răspunsul „Particip”.
