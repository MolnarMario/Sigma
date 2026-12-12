# Integrarea fazei 5 — Fișe interactive

Ramura `feat/faza-5-fise-interactive` pornește din `9459fc6`. Destinația este `main`. Faza 4 (Părinte) se integrează separat.

## Înainte de merge

1. Pe ramura PR-ului, într-un checkout curat, rulează `git fetch origin main` și `git merge origin/main`. Dacă apar conflicte, rezolvă-le înainte de teste.
2. În `src/App.tsx` păstrează ruta publică `/fisa/:token` cu `Solve` în `PublicLayout` și toate rutele deja integrate pentru Părinte. În `ProfesorArea.tsx` păstrează meniul, grupele, prezența și feedbackul din faza 3. Ruta `fise/:id?` trebuie să încarce `Worksheets`. Elimină doar placeholder-ele pentru fișe.
3. Păstrează `mathlive` în package.json. Dacă există conflicte în lockfile, pornește de la versiunea din main și rulează `npm install --package-lock-only` după reconcilierea dependențelor. Verifică diferențele.
4. Compară versiunile migrațiilor din main și din baza țintă. Versiunea inițială `20261212000011` era ocupată în main de `20261212000011_profesor.sql`, așa că migrarea a fost renumerotată la `20261212000021` la integrare. Dacă alt PR modifică `check_item_answer`, combină schimbările și retestează toate tipurile de exerciții.
5. Rulează `npm ci`, `npm run lint`, `npm run test:db` și `npm run build`. Publică rezolvările pe ramura PR-ului și verifică CI.

## Validare pe o bază de test

- Aplică migrarea `20261212000021_completare_latex.sql` după `20261211000004_fise.sql`. Verifică în contul profesorului la `/profesor/fise` crearea unei fișe cu numeric, grilă, adevărat/fals și completare. Atribuie unei grupe și separat unui elev.
- Deschide linkul individual fără autentificare. Pentru cheia `2/3`, verifică acceptarea lui `\frac{2}{3}` și respingerea lui `4/6`. Verifică reluarea după reîncărcare, punctajul integral din prima, jumătate după indiciu și zero după două greșeli.
- Trimite fișa și verifică rezultatele profesorului. Dacă faza 4 este integrată, verifică și scorul și linkul în „Copiii mei”. Evită editarea exercițiilor deja atribuite, fiindcă poate afecta punctajele.

## Lansare

Coordonează aplicarea migrației pe baza țintă înainte de lansarea interfeței. Dacă merge-ul declanșează deploy automat, aplică migrația validată înainte de merge. Nu rula seed sau reset pe date reale. Nu sunt necesare variabile noi. După lansare verifică ambele rute. Dacă apar regresii, revino la versiunea anterioară a interfeței și verifică funcțiile SQL înainte de orice migrare corectivă.
