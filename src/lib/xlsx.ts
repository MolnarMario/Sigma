// Scriitor .xlsx minimal, fără dependențe: un fișier Excel e o arhivă zip cu câteva XML-uri.
// Arhiva e necomprimată (metoda „stored”), deci nu avem nevoie de zlib; pentru câteva sute de rânduri
// diferența de mărime nu contează. Excel, LibreOffice, Numbers și Google Sheets o deschid la fel.

/** O celulă: text, număr, da/nu, gol, o dată (YYYY-MM-DD) sau un moment (timestamp ISO, afișat în ora locală). */
export type Cell = string | number | boolean | null | undefined | { date: string } | { dateTime: string }

export interface Sheet {
  /** Numele foii (max. 31 de caractere, fără []:*?/\). */
  name: string
  header: string[]
  rows: Cell[][]
}

// Stiluri (indici în cellXfs din styles.xml)
const HEADER = 1, DATE = 2, DATE_TIME = 3, BOOL = 4

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'

function escape(text: string) {
  return text
    // caracterele de control (în afară de tab și rând nou) nu sunt permise în XML
    // oxlint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function column(index: number) {
  let name = ''
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + (n - 1) % 26) + name
  return name
}

/** Numărul de zile de la 30.12.1899, cum ține Excel datele. */
function serial(year: number, month: number, day: number, hours = 0, minutes = 0) {
  return Date.UTC(year, month - 1, day) / 86_400_000 + 25_569 + (hours * 60 + minutes) / 1440
}

function dateSerial(iso: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  return match ? serial(+match[1], +match[2], +match[3]) : null
}

function dateTimeSerial(iso: string) {
  const d = new Date(iso)
  return isNaN(d.getTime()) ? null
    : serial(d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes())
}

function text(ref: string, value: string, style = 0) {
  return `<c r="${ref}" t="inlineStr"${style ? ` s="${style}"` : ''}><is><t xml:space="preserve">${escape(value)}</t></is></c>`
}

function cell(ref: string, value: Cell): string {
  if (value == null || value === '') return ''
  if (typeof value === 'string') return text(ref, value)
  if (typeof value === 'boolean') return text(ref, value ? 'Da' : 'Nu', BOOL)
  if (typeof value === 'number') return Number.isFinite(value) ? `<c r="${ref}"><v>${value}</v></c>` : ''
  const [n, style] = 'date' in value ? [dateSerial(value.date), DATE] : [dateTimeSerial(value.dateTime), DATE_TIME]
  return n == null ? '' : `<c r="${ref}" s="${style}"><v>${n}</v></c>`
}

/** Lățimea afișată a unei celule, în caractere, ca să potrivim coloanele. */
function width(value: Cell) {
  if (value == null) return 0
  if (typeof value === 'object') return 'date' in value ? 10 : 16
  return String(value).length
}

function worksheet(sheet: Sheet) {
  const widths = sheet.header.map((title, i) =>
    Math.min(60, Math.max(8, title.length, ...sheet.rows.map(row => width(row[i]))) + 2))
  const rows = [
    `<row r="1">${sheet.header.map((title, i) => text(column(i) + 1, title, HEADER)).join('')}</row>`,
    ...sheet.rows.map((row, r) =>
      `<row r="${r + 2}">${row.map((value, i) => cell(column(i) + (r + 2), value)).join('')}</row>`),
  ]
  return XML + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
    + '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
    + `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`
    + `<sheetData>${rows.join('')}</sheetData></worksheet>`
}

const STYLES = XML + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
  + '<numFmts count="2"><numFmt numFmtId="164" formatCode="dd.mm.yyyy"/><numFmt numFmtId="165" formatCode="dd.mm.yyyy hh:mm"/></numFmts>'
  + '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
  + '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
  + '<fill><patternFill patternType="solid"><fgColor rgb="FFE8EEF9"/></patternFill></fill></fills>'
  + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
  + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
  + '<cellXfs count="5">'
  + '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
  + '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>'
  + '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="left"/></xf>'
  + '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="left"/></xf>'
  + '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="center"/></xf>'
  + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'

function sheetName(name: string, used: Set<string>) {
  const base = name.replace(/[[\]:*?/\\]/g, ' ').trim().slice(0, 31) || 'Foaie'
  let unique = base
  for (let i = 2; used.has(unique.toLowerCase()); i++) unique = base.slice(0, 31 - String(i).length - 1) + ' ' + i
  used.add(unique.toLowerCase())
  return unique
}

function workbookFiles(sheets: Sheet[]): [string, string][] {
  const used = new Set<string>()
  const names = sheets.map(s => sheetName(s.name, used))
  const ids = sheets.map((_, i) => i + 1)
  return [
    ['[Content_Types].xml', XML + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      + '<Default Extension="xml" ContentType="application/xml"/>'
      + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
      + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
      + ids.map(i => `<Override PartName="/xl/worksheets/sheet${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')
      + '</Types>'],
    ['_rels/.rels', XML + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
      + '</Relationships>'],
    ['xl/workbook.xml', XML + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
      + `<sheets>${ids.map((i, k) => `<sheet name="${escape(names[k])}" sheetId="${i}" r:id="rId${i}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', XML + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + ids.map(i => `<Relationship Id="rId${i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i}.xml"/>`).join('')
      + `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`
      + '</Relationships>'],
    ['xl/styles.xml', STYLES],
    ...sheets.map((sheet, i): [string, string] => [`xl/worksheets/sheet${i + 1}.xml`, worksheet(sheet)]),
  ]
}

// ── zip (metoda 0 = stored) ──────────────────────────────────────────────
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

function crc32(bytes: Uint8Array) {
  let crc = 0xFFFFFFFF
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xFF] ^ (crc >>> 8)
  return (crc ^ 0xFFFFFFFF) >>> 0
}

function zip(files: [string, string][]): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder()
  const entries = files.map(([name, content]) => {
    const data = encoder.encode(content)
    return { name: encoder.encode(name), data, crc: crc32(data) }
  })
  const size = entries.reduce((sum, e) => sum + 30 + e.name.length + e.data.length + 46 + e.name.length, 22)
  const out = new Uint8Array(size)
  const view = new DataView(out.buffer)
  let pos = 0
  const u16 = (v: number) => { view.setUint16(pos, v, true); pos += 2 }
  const u32 = (v: number) => { view.setUint32(pos, v, true); pos += 4 }
  const bytes = (b: Uint8Array) => { out.set(b, pos); pos += b.length }
  // dată fixă 01.01.2026 00:00 în format DOS; nu contează pentru Excel
  const dosTime = 0, dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1
  const header = (e: typeof entries[number]) => {
    u16(20); u16(0x0800); u16(0); u16(dosTime); u16(dosDate) // versiune, flag UTF-8, stored, timp, dată
    u32(e.crc); u32(e.data.length); u32(e.data.length); u16(e.name.length); u16(0)
  }
  const offsets = entries.map(e => {
    const offset = pos
    u32(0x04034B50); header(e); bytes(e.name); bytes(e.data)
    return offset
  })
  const directory = pos
  entries.forEach((e, i) => {
    u32(0x02014B50); u16(20); header(e)
    u16(0); u16(0); u16(0); u32(0); u32(offsets[i]); bytes(e.name)
  })
  const directorySize = pos - directory
  u32(0x06054B50); u16(0); u16(0); u16(entries.length); u16(entries.length)
  u32(directorySize); u32(directory); u16(0)
  return out
}

/** Construiește fișierul .xlsx (octeții arhivei). */
export function buildXlsx(sheets: Sheet[]) {
  if (!sheets.length) throw new Error('Un fișier Excel are nevoie de cel puțin o foaie.')
  return zip(workbookFiles(sheets))
}

/** Construiește fișierul și îl descarcă în browser. */
export function downloadXlsx(fileName: string, sheets: Sheet[]) {
  const blob = new Blob([buildXlsx(sheets)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName.replace(/[\\/:*?"<>|]/g, '-')
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
