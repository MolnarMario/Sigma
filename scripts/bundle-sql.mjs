// Lipește toate migrațiile (+ seed) într-un singur fișier, ca să-l puteți rula dintr-o bucată
// în Supabase → SQL Editor, fără Supabase CLI.
//
//   npm run db:bundle            → supabase/_bundle.sql  (migrații + seed)
//   npm run db:bundle -- --no-seed
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const root = fileURLToPath(new URL('..', import.meta.url))
const migDir = join(root, 'supabase', 'migrations')
const files = readdirSync(migDir).filter((f) => f.endsWith('.sql')).sort().map((f) => join(migDir, f))
if (!process.argv.includes('--no-seed')) files.push(join(root, 'supabase', 'seed.sql'))

const out = files
  .map((f) => `-- ▼▼▼ ${f.slice(root.length).replace(/\\/g, '/')} ▼▼▼\n${readFileSync(f, 'utf8')}`)
  .join('\n\n')
const target = join(root, 'supabase', '_bundle.sql')
writeFileSync(target, out)
console.log(`Scris ${target} (${files.length} fișiere). Deschideți-l, copiați tot și rulați în SQL Editor.`)
