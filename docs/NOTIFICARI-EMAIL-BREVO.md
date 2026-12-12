# Notificări pe email cu Brevo — analiză (neimplementat)

> **Stare:** doar documentație, amânat pe mai târziu. Nimic din ce e descris aici nu există încă în cod.
> Leagă de punctul „Notificări pe email ca rezervă” din [Faza 7](FAZE.md#faza-7--bonus-dacă-rămâne-timp).

## De ce Brevo

WhatsApp Cloud API cere verificarea afacerii la Meta, șabloane aprobate și un număr dedicat: prea mult
pentru trimiteri automate acum. Brevo (fost Sendinblue) trimite emailuri tranzacționale printr-un singur
apel HTTP și are un plan gratuit de **300 de emailuri pe zi**. E o firmă din UE (Franța), un plus pentru GDPR
cu datele părinților.

Brevo vinde și trimitere pe WhatsApp, dar tot prin Meta Business, deci nu ocolește problema de mai sus.

## Se potrivește cu ce avem

- Triggerele scriu deja fiecare notificare în outbox-ul `notifications`
  (`supabase/migrations/20261211000001_schema.sql`), iar decizia din FAZE.md a fost tocmai ca un canal
  real să se adauge fără să schimbăm modul în care se generează notificările.
- Avem deja funcții serverless pe Vercel (`api/account.ts`), deci un trimițător de email e încă una.
- Trimiterea propriu-zisă e un `fetch`, fără SDK:

  ```ts
  await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': process.env.BREVO_API_KEY!, 'content-type': 'application/json' },
    body: JSON.stringify({
      sender: { name: 'Sigma', email: 'notificari@domeniul-nostru.ro' },
      to: [{ email: parent.email, name: parent.full_name }],
      subject,
      textContent: message, // + link-ul absolut, ca în waText()
    }),
  })
  ```

Partea grea nu e codul, ci ce face trimiterea **sigură** în lumea reală.

## Ce trebuie pentru o trimitere de încredere

1. **Domeniu propriu, autentificat în Brevo (SPF, DKIM, DMARC). Obligatoriu.**
   Fără el, Gmail și Yahoo trimit mesajele în spam sau le resping, iar o adresă @gmail.com nu poate fi
   expeditor. Înseamnă câteva înregistrări DNS (~30 de minute plus propagarea). De pasul ăsta depinde dacă
   emailurile chiar ajung.

2. **Stare separată pe canal.**
   Azi o notificare are un singur `status`. Dacă emailul o marchează `trimis`, dispare din coada manuală
   de WhatsApp a adminului. Variante:
   - coloane noi pe `notifications`: `email_status`, `email_sent_at`, `email_attempts`, `email_error`; sau
   - un tabel mic `deliveries (notification_id, channel, status, attempts, error, sent_at)`, mai curat dacă
     mai vin canale (WhatsApp API, SMS).

3. **Fără trimiteri duble.**
   Trimițătorul își „revendică” un lot atomic înainte să trimită, de ex.
   `update … set email_status = 'se_trimite' where … and email_status = 'in_asteptare' returning *`
   sau `select … for update skip locked` într-o funcție SQL. Aceeași idee ca actualizarea condiționată din
   `markSent` (`src/pages/admin/Notifications.tsx`).

4. **Golirea outbox-ului periodic, nu din trigger.**
   Un Vercel Schedule (sau `pg_cron`) la 1–5 minute: ia ce e în așteptare, trimite, reîncearcă eșecurile
   de cel mult N ori, apoi marchează `esuat` cu motivul. Se reface singur după o pană Brevo. Un webhook
   Supabase la insert e mai rapid, dar pierde mesaje când apelul eșuează.

5. **Adrese de email reale.**
   `profiles.email` e `not null unique`, dar la părinți trebuie să fie adresa pe care o citesc, nu una de
   demo. Opțional: webhook-ul Brevo pentru bounce/plângeri, ca adresele moarte să fie marcate.

6. **Limita de 300 pe zi.**
   Cel mai mare volum vine din feedbackul după fiecare ședință. La ~100 de elevi suntem confortabil sub
   limită, dar o zi aglomerată o poate atinge. Ce depășește trebuie doar să aștepte ziua următoare
   (stare `in_asteptare`), nu să fie marcat eșuat.

## De știut

- Planul gratuit adaugă branding Brevo în emailuri; acceptabil pentru un centru educațional.
- Părinții citesc WhatsApp mult mai des decât emailul. Emailul e un **al doilea canal automat** pe lângă
  fluxul manual `wa.me`, nu un înlocuitor.
- Cheia API stă doar pe server (`BREVO_API_KEY` în variabilele de mediu Vercel), la fel ca cheia secretă
  Supabase din `api/account.ts`.
- Alternativa deja menționată în FAZE.md, Resend, se integrează la fel; analiza de mai sus e valabilă
  pentru orice furnizor de email tranzacțional.

## Efort estimat: ~o zi

- [ ] Domeniu + înregistrări DNS (SPF, DKIM, DMARC) verificate în Brevo
- [ ] Migrație: starea pe canal (coloane sau tabel `deliveries`) + funcția de revendicare atomică, cu teste
      în `supabase/tests`
- [ ] `api/notify-email.ts`: revendică lotul, trimite prin Brevo, reîncercări limitate, respectă limita zilnică
- [ ] Programare la câteva minute (Vercel Schedule sau `pg_cron`), protejată cu un secret
- [ ] `/admin/notificari`: afișează starea emailului lângă cea de WhatsApp
- [ ] `BREVO_API_KEY` în Vercel
