# Σigma — planul pe faze

Plan de dezvoltare pentru tema **„Aplicație de gestiune educațională”** (Mate Interactiva, Code & Cookies 2026).

🌐 Live: **https://sigma-bay-omega.vercel.app** · conturi demo în [README](../README.md#conturi-demo)

## Pe scurt

| # | Fază | Efort | Depinde de | Stare |
|---|---|---|---|---|
| 0 | [Setup](#faza-0--setup) | M | — | ✅ gata |
| 1 | [Fundația: login și roluri](#faza-1--fundația-login-și-roluri) | S | 0 | ✅ gata |
| 2 | [Modul Admin](#faza-2--modul-admin-obligatoriu) | L | 1 | ✅ gata |
| 3 | [Modul Profesor](#faza-3--modul-profesor) | M | 1 | ✅ gata |
| 4 | [Modul Părinte](#faza-4--modul-părinte) | M | 1 | ✅ gata |
| 5 | [Fișe interactive](#faza-5--fișe-interactive) | L | 1 | ✅ gata |
| 6 | [Notificări și finisare](#faza-6--notificări-și-finisare) | M | 2–5 | 🟡 notificările wa.me gata, rămâne finisarea pentru demo |
| 7 | [Bonus](#faza-7--bonus-dacă-rămâne-timp) | — | 6 | 🟡 3 din 6 |

**Efort:** S = câteva ore pentru o persoană · M = o jumătate de zi · L = o zi sau mai mult.

**Cum împărțim echipa.** După faza 1, fazele 2–5 se pot lucra **în paralel**: baza de date e deja completă,
deci fiecare modul doar citește și scrie în tabele existente.

| Persoana | Lucrează pe |
|---|---|
| A | Faza 2 (Admin), cea mai mare |
| B | Fazele 3 + 4 (Profesor + Părinte), care folosesc aceleași date |
| C | Faza 5 (Fișe), cea mai independentă și cea mai „wow” |
| toți | Faza 6, împreună, la final |

**Unde suntem (12 decembrie 2026, seara).** Toate cerințele obligatorii din temă sunt pe `main` și live:
fazele 0–5 sunt gata, iar notificările WhatsApp merg prin outbox-ul `wa.me` din `/admin/notificari`. Rămân
finisarea pentru demo (faza 6) și bonusurile mari: email, exerciții vizuale, plată online (faza 7).

**Regula de aur.** Securitatea e în baza de date (RLS), nu în frontend. Dacă o interogare întoarce „prea puțin”,
nu ocoliți RLS-ul. Verificați cu ce rol sunteți logați și citiți politicile din `supabase/migrations/…_rls.sql`.
După orice modificare de SQL: `npm run test:db` (118 verificări).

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
- [x] Pagina de login e **pagina principală** (`/`; `/login` rămâne pentru link-urile vechi, PR #12). Cine e deja
      logat ajunge direct în panoul lui
- [x] Login cu email **sau telefon** + parolă, mesaje de eroare în română (PR #7). Telefonul trece prin
      `api/account.ts`, care întoarce sesiunea doar dacă parola e corectă
- [x] Limită pe telefon: 5 încercări greșite în 15 minute per număr (`login_attempts` + `claim_login_attempt`,
      verificare și rezervare atomice). Dacă limita nu poate rula, login-ul e refuzat
- [x] Fără înregistrare liberă: conturile le creează adminul, cu parolă, deja confirmate (`api/account.ts`).
      Un cont vechi fără profil primește ecranul „Contul tău nu e asociat” (cu „Verifică din nou”)
- [x] Redirect după login, în funcție de rol: `admin → /admin`, `profesor → /profesor`, `parinte → /parinte`
- [x] `<RequireRole role="…">` pentru rute protejate; fără sesiune se ajunge la login (`/`) și apoi înapoi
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

✅ **Gata** (PR #4, completat în PR #5, #6, #7, #11)

**Obiectiv:** adminul gestionează tot și vede dintr-o privire ce trebuie rezolvat.

### Sarcini
**Dashboard** (`/admin`), din view-ul `v_admin_dashboard`
- [x] Carduri: elevi activi, abonamente care expiră curând, expirate, neachitate (număr și sumă)
- [x] Liste rapide: „expiră curând” și „neachitate”, din `v_subscriptions` cu `status`, `sessions_left`, `days_left`
- [x] Buton **„Trimite reminder de plată”**: inserează în `notifications` (`kind = 'reminder_plata'`)

**Elevi și părinți** (`/admin/elevi`)
- [x] Listă cu căutare și filtru pe clasă; adăugare/editare elev (nume, clasă, activ, data nașterii)
- [x] Clase: elevii sunt în clasa **0 (pregătitoare) … VIII**; grupele doar **0 … VI** sau „Clase mixte” (PR #11).
      Grupele vechi de VII–VIII au devenit „Clase mixte”
- [x] Adăugare părinte (nume, email, telefon WhatsApp) în `profiles` cu `role = 'parinte'`. Telefonul e în format
      internațional **E.164** (`+40722123456`, merg și numere din străinătate) și unic per profil (PR #7)
- [x] Legare părinte ↔ elev (`child_parents`); un părinte poate avea mai mulți elevi
- [x] Pagina elevului: grupe, abonamente, istoricul prezențelor, feedback

**Profesori** (`/admin/profesori`)
- [x] Adăugare profesor (`profiles`, `role = 'profesor'`) și grupele atribuite direct la creare (PR #6).
      Profesorii fără cont au statusul „Fără cont”, explicat în listă

**Grupe** (`/admin/grupe`)
- [x] Creare/editare: nume („Clasa a V-a – grupa 1”), clasă, profesor, zile (`weekdays`), oră început/sfârșit
- [x] Adăugare/scoatere elevi (`group_members`)

**Abonamente** (`/admin/abonamente`)
- [x] Creare: tip `sedinte` (N ședințe) sau `perioada` (de la/până la), preț, dată de început, grupă (opțional)
- [x] **Pachete predefinite** (dropdown, PR #11), din `src/pages/admin/plans.ts`: BASIC / STANDARD / PLUS / PREMIUM,
      primare (I–IV) sau gimnaziale (V–VIII), grup (1h 30) sau individual (1h). Pachetul completează ședințele,
      prețul și valabilitatea; pachetele potrivite clasei elevului apar primele, iar adminul poate ajusta valorile
- [x] Grupa e sugerată după clasa elevului; dacă abonamentul nu se salvează, înscrierea în grupă creată
      de aceeași salvare se anulează (PR #5)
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

✅ **Gata** (PR #10). Rezultatele fișelor au venit cu faza 5: pe fiecare fișă, pe grupă (media grupei și a
fiecărui copil, în pagina grupei) și pe copil (toate fișele lui, în „Copiii mei”).

**Obiectiv:** prezența unei grupe se face în mai puțin de 30 de secunde, de pe telefon.

### Sarcini
- [x] `/profesor` — **Grupele mele** (doar ale mele, garantat de RLS): numărul de elevi activi și **următoarea
      ședință** calculată din orar (ora României), ordonate după cea mai apropiată ședință. Grupele inactive nu au buton de prezență
- [x] **Prezență rapidă** (`/profesor/grupe/:id/prezenta`):
  - câte un rând per elev, cu butoane mari Prezent / Absent, plus „Toți prezenți” și tema ședinței (opțional)
  - salvare printr-un singur apel `rpc('save_attendance', { p_group, p_day, p_topic, p_marks })`: o tranzacție
    cu drepturile profesorului și RLS. Creează sau refolosește ședința zilei; corectura sau retrimiterea
    aceleiași liste **nu consumă de două ori** (de aceea nu folosim `attendance.upsert`)
  - lângă fiecare elev: ședințele rămase din `rpc('teacher_balances', { p_group })` (badge roșu la ≤ 2,
    „Pe perioadă”, „Fără abonament activ”). Profesorul vede doar soldul, nu prețuri, plăți sau notițe
  - după salvare: rezumat (prezenți, absenți, cine a lipsit), „Modifică prezența” și întoarcere automată
    la „Grupele mele” în 10 secunde
- [x] **Istoricul ședințelor** grupei (`/profesor/grupe/:id`), cu tema și prezențele fiecărei ședințe
- [x] **Feedback** per elev, din ecranul de prezență (legat de grupă) sau din **Copiii mei** (feedback individual).
      Feedbackul de azi se poate edita; dacă notificarea către părinte e încă în așteptare, se corectează
      mesajul ei, fără a trimite unul nou (`notifications.feedback_id`)
- [x] **Copiii mei** (`/profesor/copii`): elevii activi din grupele mele, cu căutare, filtru pe grupă, clasă și vârstă
- [x] **Evenimente** (`/profesor/evenimente`), peste plan: profesorul vede evenimentele la care sunt invitate
      grupele lui și **organizează activități proprii** (atelier, concurs, serbare, altă activitate) cu
      invitații individuale (`event_children`). Crearea și invitarea sunt atomice (`rpc('teacher_event', …)`),
      iar doar autorul poate completa lista. Vede confirmările părinților pe fiecare invitat
- [ ] Rezultatele fișelor pe grupă și pe elev (`v_submissions`), după faza 5
- [ ] `/profesor/notificari`: azi doar o stare goală

### Gata când
- [x] Al doilea punct din demo merge: o prezență, o absență, un feedback, iar consumul se vede actualizat
- [x] Prof. Marin nu vede grupele lui Ionescu (verificat și în `npm run test:db`)

---

## Faza 4 — Modul Părinte

✅ **Gata** (PR #8, #9, #10)

**Obiectiv:** părintele vede tot ce ține de elevul lui, fără să sune pe nimeni.

### Sarcini
- [x] `/parinte` — **Copiii mei**: câte o pagină per elev, cu selector sus dacă are mai mulți
- [x] **Abonament:** ședințe rămase sau zile rămase, perioada, stare, achitat/neachitat (`v_subscriptions`)
- [x] **Prezențe:** listă cu data, tema și prezent/absent, cea mai nouă prima
- [x] **Feedback** de la profesori, cel mai nou primul, cu numele profesorului
- [x] **Fișe:** primite, termen, scor sau stare (`v_submissions`) + link „Deschide fișa” (`/fisa/<token>` din `submissions`).
      Rezolvarea propriu-zisă vine cu faza 5
- [x] **Evenimente** (`/parinte/evenimente`, `/parinte/evenimente/:id`): detalii + **„Particip”** / **„Nu particip”**
      pentru fiecare elev invitat (`event_rsvps.upsert({ event_id, child_id, response })`). Merge și pentru
      evenimentele adminului (invitație pe grupă), și pentru cele create de profesor (invitație individuală).
      Acesta e link-ul din notificarea WhatsApp
- [x] **Notificările mele** (`/parinte/notificari`, filtrat automat pe destinatar), cu link „Vezi detalii” /
      „Deschide fișa” doar spre paginile aplicației

### Gata când
- [x] Al patrulea punct din demo merge: părintele vede abonamentul și feedback-ul, confirmă la eveniment,
      iar adminul (și profesorul organizator) vede confirmarea
- [x] Popescu nu poate vedea datele Sofiei (verificat și în `npm run test:db`)

---

## Faza 5 — Fișe interactive

✅ **Gata** (PR #16, completat în PR #20, #22, #25 și PR-ul cu rezultatele pe grupă și pe copil). Pe lângă
planul de mai jos: tastatură matematică, grile cu mai multe variante corecte, valori generate pentru fiecare
elev și reluarea fișelor de antrenament. Detalii: [INTEGRARE-FAZA-5.md](INTEGRARE-FAZA-5.md).

**Obiectiv:** profesorul creează o fișă cu formule, elevul o rezolvă cu indicii, toți văd scorul.

### Sarcini
**Editor** (`/profesor/fise`, `/profesor/fise/:id`)
- [x] Listă de fișe (ale mele + biblioteca comună); creare: titlu, capitol, clasă
- [x] Exerciții (`worksheet_items`), cu previzualizare live KaTeX (`<Tex>`):
  - **numeric**: `answer = { value, tolerance }` (elevul poate scrie `5/6`, `0,83`)
  - **grilă**: `options = [...]`, `answer = { index }`
  - **adevărat/fals**: `answer = { value: true|false }`
  - **completare**: `answer = { accepted: ["2/3", ...] }`
  - plus indiciu, soluție, punctaj, ordine
- [x] **Atribuire** către grupă sau elev, cu termen (`assignments.insert`). Trigger-ul creează câte un link per elev și notifică părinții

**Rezolvare** (`/fisa/:token`, **fără cont**)
- [x] `rpc('fisa_get', { p_token })`: titlu, numele elevului, exercițiile (fără răspunsuri), progresul
- [x] Câte un exercițiu pe ecran sau toate pe o pagină, cu input potrivit tipului
- [x] „Verifică” → `rpc('fisa_check', { p_token, p_item, p_answer })`:
  - corect: ✓ verde, cu animație
  - greșit la prima încercare: se arată indiciul
  - greșit a doua oară: se arată soluția, exercițiul se închide
- [x] „Trimite fișa” → `rpc('fisa_submit', { p_token })`, ecran final cu scorul. Punctaj: din prima = 100%, după indiciu = 50%
- [x] Merge pe telefon (elevii vor deschide link-ul din WhatsApp-ul părintelui)

**Rezultate**
- [x] Profesor: tabel pe fișă (elev × scor, cine n-a trimis, media), media pe grupă și istoricul fiecărui copil, din `v_submissions`
- [x] Părinte: scorul elevului în pagina lui (gata din faza 4, se umple când elevii trimit fișe)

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
**Deocamdată doar prin `wa.me`, trimise manual de admin.** Aplicația nu trimite nimic singură: adminul
deschide WhatsApp cu mesajul deja scris și apasă „Trimite” acolo.
- [x] `/admin/notificari`: outbox cu filtre (de trimis / trimise / toate), tip, căutare după părinte, elev,
      telefon sau text. Fiecare mesaj e afișat exact cum pleacă (text + link absolut)
- [x] Buton **„Trimite pe WhatsApp”**: link `wa.me` din `waLink(phone, message, link)` (`src/lib/whatsapp.ts`),
      care marchează notificarea `trimis`. Telefonul e cel actual din profilul părintelui. Pentru că `wa.me` nu
      confirmă trimiterea, orice mesaj trimis se poate muta înapoi la „De trimis”; există și „Marchează trimisă”
- [x] **„Trimite pe rând”** pentru toate cele în așteptare: un dialog „Mesajul 3 din 17” cu un buton per mesaj
      (browserul permite o singură fereastră nouă per click), plus „Sari peste” și „Oprește”
- [x] Din panou, după „Trimite reminder de plată”, link direct spre outbox
- [x] Panou → „Expiră curând” → **„Trimite reminder de reînnoire”**, manual, pentru orice abonament care
      expiră (inclusiv cele pe perioadă, pentru care nu există trigger)
- [ ] Mai târziu, nu acum: WhatsApp Cloud API (număr de test Meta) într-o funcție serverless care golește outbox-ul
- [ ] Mai târziu, nu acum: reminder zilnic pentru abonamentele pe perioadă care expiră (pg_cron sau Vercel Cron)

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

Încheiere: *„Securitatea nu e în butoane, e în baza de date: peste 100 de teste automate o verifică.”*

---

## Faza 7 — Bonus (dacă rămâne timp)

În ordinea raport impact/efort:
- [x] **Export Excel** pentru prezențe și plăți: la admin (panou → „Export Excel”, toate prezențele și abonamentele)
      și la părinte (situația fiecărui copil). Scriitor `.xlsx` propriu, fără dependențe (`src/lib/xlsx.ts`)
- [x] **Fișe cu numere aleatorii**: același exercițiu, alte numere pentru fiecare elev (PR #22)
- [x] **Bibliotecă de fișe pe capitole**, cu filtre și „duplică fișa” (PR #22)
- [ ] **Notificări pe email** ca rezervă (Resend sau Brevo + o funcție serverless). Analiză:
      [NOTIFICARI-EMAIL-BREVO.md](NOTIFICARI-EMAIL-BREVO.md)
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
| Prezența se salvează prin `save_attendance` (o tranzacție) | corectura sau dublul click nu consumă de două ori; două salvări simultane pe aceeași grupă și zi se serializează |
| Profesorul vede soldul prin `teacher_balances`, nu `subscriptions` | știe câte ședințe mai are elevul, fără acces la prețuri, plăți sau notițe |
| Limita de login cu telefon stă în baza de date | `api/account.ts` loghează de pe server, deci Supabase vede IP-ul serverului; limita pe număr e singura corectă |
| Telefon E.164, unic per profil | e formatul cerut de `wa.me`; un număr duce la exact o persoană la login, iar notificările nu se dublează |
| Clase 0–VIII, grupe doar 0–VI | oferta actuală a școlii; VII–VIII rămân pentru elevi, fără grupe deocamdată |
| Profesorul invită elevi individual (`event_children`) prin `teacher_event` | invitația rămâne valabilă dacă elevul schimbă grupa; profesorii nu primesc drept general de scriere în `events` |
