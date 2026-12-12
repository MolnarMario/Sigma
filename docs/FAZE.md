# Σigma — planul pe faze

Plan de dezvoltare pentru tema **„Aplicație de gestiune educațională”** (Mate Interactiva, Code & Cookies 2026).

🌐 Live: **https://sigma-bay-omega.vercel.app** · conturi demo în [README](../README.md#conturi-demo)

## Pe scurt

| # | Fază | Efort | Depinde de | Stare |
|---|---|---|---|---|
| 0 | [Setup](#faza-0--setup) | M | — | ✅ gata |
| 1 | [Fundația: login și roluri](#faza-1--fundația-login-și-roluri) | S | 0 | ✅ gata |
| 2 | [Modul Admin](#faza-2--modul-admin-obligatoriu) | L | 1 | ✅ gata |
| 3 | [Modul Profesor](#faza-3--modul-profesor) | M | 1 | ⬜ |
| 4 | [Modul Părinte](#faza-4--modul-părinte) | M | 1 | ⬜ |
| 5 | [Fișe interactive](#faza-5--fișe-interactive) | L | 1 | ⬜ |
| 6 | [Notificări și finisare](#faza-6--notificări-și-finisare) | M | 2–5 | ⬜ |
| 7 | [Bonus](#faza-7--bonus-dacă-rămâne-timp) | — | 6 | ⬜ |

**Efort:** S = câteva ore pentru o persoană · M = o jumătate de zi · L = o zi sau mai mult.

**Cum împărțim echipa.** După faza 1, fazele 2–5 se pot lucra **în paralel**: baza de date e deja completă,
deci fiecare modul doar citește și scrie în tabele existente.

| Persoana | Lucrează pe |
|---|---|
| A | Faza 2 (Admin), cea mai mare |
| B | Fazele 3 + 4 (Profesor + Părinte), care folosesc aceleași date |
| C | Faza 5 (Fișe), cea mai independentă și cea mai „wow” |
| toți | Faza 6, împreună, la final |

**Regula de aur.** Securitatea e în baza de date (RLS), nu în frontend. Dacă o interogare întoarce „prea puțin”,
nu ocoliți RLS-ul. Verificați cu ce rol sunteți logați și citiți politicile din `supabase/migrations/…_rls.sql`.
După orice modificare de SQL: `npm run test:db`.

---

## Faza 0 — Setup

✅ **Gata** (PR #1)

- [x] Repo GitHub, proiect Vercel legat de repo (deploy automat din `main`, preview pe fiecare PR)
- [x] Proiect Supabase `sigma` (Frankfurt), confirmarea pe email dezactivată
- [x] Schema completă: profiluri, elevi, grupe, abonamente, ședințe, prezențe, feedback, evenimente, fișe, notificări
- [x] RLS pe toate tabelele: admin, profesor, părinte, anonim
- [x] Trigger de consum automat al abonamentelor, cu restituire la absență sau ștergere
- [x] Notificări generate automat în tabelul `notifications` (outbox)
- [x] Funcțiile pentru fișe: `fisa_get`, `fisa_check`, `fisa_submit`
- [x] Date demo + 7 conturi (`npm run demo:users`)
- [x] Teste pe Postgres în memorie (`npm run test:db`, ~60 de verificări)
- [x] Frontend: Vite + React + TS + Tailwind + KaTeX, rute de bază, pagină de stare

---

## Faza 1 — Fundația: login și roluri

✅ **Gata** (PR #3)

**Obiectiv:** fiecare utilizator se loghează și ajunge automat în „camera” lui.

### Sarcini
- [x] `AuthProvider` (context React): sesiunea Supabase + profilul (`profiles` unde `user_id = auth.uid()`)
- [x] Pagina `/login`: email **sau telefon** + parolă, mesaje de eroare în română. Telefonul trece prin
      `api/account.ts`, care întoarce sesiunea doar dacă parola e corectă
- [x] Fără înregistrare liberă: conturile le creează adminul, cu parolă, deja confirmate (`api/account.ts`).
      Un cont vechi fără profil primește ecranul „Contul tău nu e asociat” (cu „Verifică din nou”)
- [x] Redirect după login, în funcție de rol: `admin → /admin`, `profesor → /profesor`, `parinte → /parinte`
- [x] `<RequireRole role="…">` pentru rute protejate; fără sesiune se ajunge la `/login` și apoi înapoi
- [x] Layout per rol: meniu lateral pe desktop, tab-uri pe mobil, numele utilizatorului, buton „Ieșire”
- [x] Componente comune: `Button`, `Card`, `StatCard`, `PageHeader`, `Table`, `Modal`, `Badge`, `SubscriptionBadge`,
      `EmptyState`, `Loading`/`Spinner`, `ErrorBox`, `Input`/`Select`/`Textarea`, toast-uri
- [x] `useQuery`/`useMutation` peste Supabase, cu încărcare și erori traduse
- [x] Bonus: conturile demo intră dintr-un click pe pagina de login (ascunse cu `VITE_HIDE_DEMO=1`)

### Gata când
- [x] Toate cele 7 conturi demo se loghează și ajung pe panoul corect
- [x] Un părinte care scrie manual `/admin` e redirecționat
- [x] Refresh-ul paginii păstrează sesiunea

### Cum construiți pe ea (fazele 2–5)

**Unde adăugați pagini.** Fiecare zonă are un singur fișier cu meniul și subrutele, ca să nu vă călcați pe picioare:
`src/pages/admin/AdminArea.tsx`, `src/pages/profesor/ProfesorArea.tsx`, `src/pages/parinte/ParinteArea.tsx`.
Înlocuiți `<Placeholder …/>` cu pagina voastră (un fișier nou în același folder). `App.tsx` nu trebuie atins.

**Cine e logat.**
```tsx
import { useAuth } from '../../lib/auth'
const { profile } = useAuth() // profile.id = id-ul din `profiles`, profile.role, profile.full_name
```

**Citire și scriere.**
```tsx
import { useMutation, useQuery } from '../../lib/query'
import { useToast } from '../../lib/toast'

const { data, loading, error, refetch } = useQuery(
  () => supabase.from('v_subscriptions').select('*').order('days_left'), [])

const toast = useToast()
const save = useMutation((c: Partial<Child>) => supabase.from('children').insert(c))
const { error } = await save.mutate({ full_name, grade })
if (error) toast.error(error); else { toast.success('Elev adăugat'); refetch() }
```

**Componente** (toate în `src/components/ui.tsx`):
```tsx
if (loading) return <Loading />
if (error) return <ErrorBox message={error} onRetry={refetch} />
<PageHeader title="Elevi" actions={<Button onClick={…}>Adaugă</Button>} />
<Card title="Expiră curând" padded={false}>
  <Table rows={data} rowKey={(r) => r.id} empty={<EmptyState title="Nimic de rezolvat" />}
    columns={[{ key: 'n', header: 'Elev', render: (r) => r.child_name },
              { key: 's', header: 'Stare', render: (r) => <SubscriptionBadge status={r.status} paid={r.paid} /> }]} />
</Card>
<Modal open={open} onClose={() => setOpen(false)} title="Elev nou" footer={<Button type="submit" form="f">Salvează</Button>}>
  <form id="f" onSubmit={…}><Input label="Nume" required … /></form>
</Modal>
```

---

## Faza 2 — Modul Admin (obligatoriu)

✅ **Gata**

**Obiectiv:** adminul gestionează tot și vede dintr-o privire ce trebuie rezolvat.

### Sarcini
**Dashboard** (`/admin`), din view-ul `v_admin_dashboard`
- [x] Carduri: elevi activi, abonamente care expiră curând, expirate, neachitate (număr și sumă)
- [x] Liste rapide: „expiră curând” și „neachitate”, din `v_subscriptions` cu `status`, `sessions_left`, `days_left`
- [x] Buton **„Trimite reminder de plată”**: inserează în `notifications` (`kind = 'reminder_plata'`)

**Elevi și părinți** (`/admin/elevi`)
- [x] Listă cu căutare și filtru pe clasă; adăugare/editare elev (nume, clasă, activ)
- [x] Adăugare părinte (nume, email, telefon WhatsApp) în `profiles` cu `role = 'parinte'`
- [x] Legare părinte ↔ elev (`child_parents`); un părinte poate avea mai mulți elevi
- [x] Pagina elevului: grupe, abonamente, istoricul prezențelor, feedback

**Profesori** (`/admin/profesori`)
- [x] Adăugare profesor (`profiles`, `role = 'profesor'`) și grupele atribuite

**Grupe** (`/admin/grupe`)
- [x] Creare/editare: nume („Clasa a V-a – grupa 1”), clasă, profesor, zile (`weekdays`), oră început/sfârșit
- [x] Adăugare/scoatere elevi (`group_members`)

**Abonamente** (`/admin/abonamente`)
- [x] Creare: tip `sedinte` (N ședințe) sau `perioada` (de la/până la), preț, dată de început, grupă (opțional)
- [x] Marcare achitat/neachitat (`paid`, `paid_at`)
- [x] Afișare consum: `sessions_used / sessions_total` + badge de stare. **Nu se editează manual**, îl calculează trigger-ul

**Evenimente** (`/admin/evenimente`)
- [x] Creare: titlu, tip (atelier, concurs, serbare), dată și oră, locație, descriere, grupe invitate (`event_groups`)
- [x] Lista confirmărilor pe eveniment (`event_rsvps`): particip / nu particip / fără răspuns

### Gata când
Primul punct din scenariul de demo merge cap-coadă: adminul creează o grupă, atribuie un profesor, adaugă elevi
și părinți, apoi configurează un abonament și un eveniment.

Din **Grupe**, creează o grupă cu orar. Dacă profesorul nu are încă profil, lasă grupa fără profesor,
apoi folosește **Profesori → Profesor nou → Atribuie grupă**. Din **Elevi și părinți → Elev nou** ajungi
direct în fișa elevului. Acolo poți crea sau asocia părinți, adăuga elevul în grupă și crea abonamentul.
Din **Evenimente**, invită grupa și deschide **Vezi confirmările**. Reminderele de plată intră în
lista de notificări în așteptare. Trimiterea pe WhatsApp ține de faza 6.

> **De știut:** la „Profesor nou” / „Părinte nou” adminul setează și parola; contul e activ imediat, iar
> datele de intrare se trimit pe WhatsApp. „Resetează parola” din listă rezolvă parolele uitate.

---

## Faza 3 — Modul Profesor

**Obiectiv:** prezența unei grupe se face în mai puțin de 30 de secunde, de pe telefon.

### Sarcini
- [ ] `/profesor`: grupele mele (doar ale mele, garantat de RLS), cu următoarea ședință
- [ ] **Prezență rapidă** (`/profesor/grupe/:id/prezenta`):
  - ședința de azi se creează sau se refolosește: `sessions.upsert({ group_id, held_on }, { onConflict: 'group_id,held_on' })`
  - câte un rând per elev, cu toggle mare prezent/absent, plus „Toți prezenți”
  - salvare: `attendance.upsert({ session_id, child_id, status })` (consumul se face singur)
  - lângă fiecare elev: ședințele rămase (badge roșu la ≤ 2)
- [ ] Istoricul ședințelor grupei, cu tema și prezențele
- [ ] **Feedback** scurt per elev (`feedback.insert({ child_id, group_id, body })`), din ecranul de prezență sau din pagina elevului
- [ ] Rezultatele fișelor pe grupă și pe elev (`v_submissions`), după faza 5

### Gata când
- Al doilea punct din demo merge: o prezență, o absență, un feedback, iar consumul se vede actualizat
- Prof. Marin nu vede grupele lui Ionescu (test manual în demo)

---

## Faza 4 — Modul Părinte

**Obiectiv:** părintele vede tot ce ține de elevul lui, fără să sune pe nimeni.

### Sarcini
- [ ] `/parinte`: câte un card per elev (dacă are mai mulți, selector sus)
- [ ] **Abonament:** ședințe rămase sau zile rămase, stare, achitat/neachitat (`v_subscriptions`)
- [ ] **Prezențe:** calendar sau listă cu prezent/absent
- [ ] **Feedback** de la profesori, cel mai nou primul
- [ ] **Fișe:** primite, termen, scor (`v_submissions`) + link „Deschide fișa” (`/fisa/<token>` din `submissions`)
- [ ] **Evenimente** (`/parinte/evenimente/:id`): detalii + butoanele **„Particip”** / **„Nu particip”**
      (`event_rsvps.upsert({ event_id, child_id, response })`). Acesta e link-ul din notificarea WhatsApp
- [ ] Notificările mele (`notifications` filtrat automat pe destinatar)

### Gata când
- Al patrulea punct din demo merge: părintele vede abonamentul și feedback-ul, confirmă la eveniment,
  iar adminul vede confirmarea
- Popescu nu poate vedea datele Sofiei (test manual în demo)

---

## Faza 5 — Fișe interactive

**Obiectiv:** profesorul creează o fișă cu formule, elevul o rezolvă cu indicii, toți văd scorul.

### Sarcini
**Editor** (`/profesor/fise`, `/profesor/fise/:id`)
- [ ] Listă de fișe (ale mele + biblioteca comună); creare: titlu, capitol, clasă
- [ ] Exerciții (`worksheet_items`), cu previzualizare live KaTeX (`<Tex>`):
  - **numeric**: `answer = { value, tolerance }` (elevul poate scrie `5/6`, `0,83`)
  - **grilă**: `options = [...]`, `answer = { index }`
  - **adevărat/fals**: `answer = { value: true|false }`
  - **completare**: `answer = { accepted: ["2/3", ...] }`
  - plus indiciu, soluție, punctaj, ordine
- [ ] **Atribuire** către grupă sau elev, cu termen (`assignments.insert`). Trigger-ul creează câte un link per elev și notifică părinții

**Rezolvare** (`/fisa/:token`, **fără cont**)
- [ ] `rpc('fisa_get', { p_token })`: titlu, numele elevului, exercițiile (fără răspunsuri), progresul
- [ ] Câte un exercițiu pe ecran sau toate pe o pagină, cu input potrivit tipului
- [ ] „Verifică” → `rpc('fisa_check', { p_token, p_item, p_answer })`:
  - corect: ✓ verde, cu animație
  - greșit la prima încercare: se arată indiciul
  - greșit a doua oară: se arată soluția, exercițiul se închide
- [ ] „Trimite fișa” → `rpc('fisa_submit', { p_token })`, ecran final cu scorul. Punctaj: din prima = 100%, după indiciu = 50%
- [ ] Merge pe telefon (elevii vor deschide link-ul din WhatsApp-ul părintelui)

**Rezultate**
- [ ] Profesor: tabel pe grupă (elev × scor, cine n-a trimis), din `v_submissions`
- [ ] Părinte: scorul elevului în pagina lui (faza 4)

### Gata când
Al treilea punct din demo merge: profesorul atribuie o fișă, elevul o rezolvă și primește feedback și scor,
iar profesorul și părintele văd rezultatele, fiecare în limitele rolului.

> Fișa demo e gata pentru testat: `/fisa/demo-ana`, `/fisa/demo-sofia`, `/fisa/demo-irina` (rezolvată).

---

## Faza 6 — Notificări și finisare

**Obiectiv:** demo-ul merge perfect, cap-coadă, din prima.

### Notificări WhatsApp
Triggerele scriu **deja** în `notifications`: abonament aproape expirat sau expirat, absență, feedback,
eveniment nou, fișă nouă, rezultat fișă.
- [ ] `/admin/notificari`: outbox cu filtre (în așteptare / trimise), destinatar, elev, mesaj
- [ ] Buton **„Trimite pe WhatsApp”**: deschide `waLink(phone, message, link)` (`src/lib/whatsapp.ts`)
      și marchează notificarea `trimis`
- [ ] „Trimite toate” pentru notificările în așteptare (deschide pe rând)
- [ ] Opțional: WhatsApp Cloud API (număr de test Meta) într-o funcție serverless care golește outbox-ul
- [ ] Opțional: reminder zilnic pentru abonamentele pe perioadă care expiră (pg_cron sau Vercel Cron)

### Finisare
- [ ] Puneți telefoanele voastre reale la părinții demo, ca mesajele să ajungă live
- [ ] Mobil: prezența, pagina părintelui și fișa arată bine pe telefon
- [ ] Stări goale, de încărcare și de eroare peste tot; texte în română, fără diacritice lipsă
- [ ] Logo, culori, favicon, titluri de pagină
- [ ] **Re-seed** înainte de prezentare: rulați din nou `supabase/seed.sql` pe o bază curată, ca datele să fie „proaspete”

### Scriptul demo-ului (≈5 minute)

| # | Cine | Ce arătăm | Cerința din temă |
|---|---|---|---|
| 1 | Admin | Dashboard → grupă nouă → profesor → elev + părinte → abonament 8 ședințe → eveniment | Modul Admin |
| 2 | Profesor | Prezență: Ana prezentă, Sofia absentă → feedback pentru Ana → abonamentul Anei scade | consum automat |
| 3 | Profesor | Atribuie „Fracții – recapitulare” grupei | fișe |
| 4 | Elev | Deschide link-ul pe telefon → greșește → primește indiciu → corect → trimite → scor | fișe interactive |
| 5 | Părinte | Vede abonamentul, feedback-ul, scorul → „Particip” la concurs | modul Părinte |
| 6 | Admin | Vede confirmarea → outbox: reminder „mai ai 1 ședință” → trimite pe WhatsApp (live, pe telefonul juriului) | notificări |
| 7 | Toți | Prof. Marin încearcă grupa lui Ionescu → nimic. Popescu încearcă datele Sofiei → nimic | acces pe roluri |

Încheiere: *„Securitatea nu e în butoane, e în baza de date: ~60 de teste automate o verifică.”*

---

## Faza 7 — Bonus (dacă rămâne timp)

În ordinea raport impact/efort:
- [ ] **Export Excel** pentru prezențe și plăți (SheetJS, din admin)
- [ ] **Fișe cu numere aleatorii**: același exercițiu, alte numere pentru fiecare elev
- [ ] **Bibliotecă de fișe pe capitole**, cu filtre și „duplică fișa”
- [ ] **Notificări pe email** ca rezervă (Resend + o funcție serverless)
- [ ] **Exerciții vizuale**: grafice și geometrie interactivă (JSXGraph sau GeoGebra embed)
- [ ] **Plată online** a abonamentelor (Stripe Checkout în modul test)

---

## Decizii luate (și de ce)

| Decizie | De ce |
|---|---|
| Supabase + RLS în loc de backend propriu | login, bază de date și securitate pe roluri gata făcute; ultimul punct din demo e rezolvat de baza de date |
| Elevul **nu are cont**; rezolvă prin link unic | tema are doar 3 roluri; link-ul ajunge la părinte pe WhatsApp, deci e flux natural |
| Consumul abonamentului e un **trigger** | nu poate fi uitat sau dublat, indiferent ce face frontend-ul |
| Notificările trec printr-un **outbox** | demo „simulare explicită” cu link `wa.me` acum, API real mai târziu, fără schimbări în baza de date |
| Adminul creează contul cu parolă, prin `api/account.ts` | fără emailuri de confirmare; nimeni nu își alege singur rolul; cheia secretă stă doar pe server |
| Cheile de răspuns rămân în baza de date | elevul nu poate „trișa” din DevTools |
