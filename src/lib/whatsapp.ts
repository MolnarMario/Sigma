// Notificări WhatsApp fără API: un link wa.me deschide WhatsApp cu mesajul deja scris.
// Varianta „simulare explicită” acceptată de tema hackathonului; se poate înlocui ulterior
// cu WhatsApp Cloud API fără să schimbe tabelul `notifications`.

/**
 * Numărul scris de admin → format internațional E.164 („+40722123456”), singurul pe care îl
 * acceptă baza de date. E același format cerut de WhatsApp și de autentificarea cu telefon
 * din Supabase, deci numărul salvat poate fi folosit mai târziu și la login.
 *
 *   „0722 123 456”        → „+40722123456”  (număr românesc, fără prefix)
 *   „+39 347 123 4567”    → „+393471234567” (părinte în străinătate)
 *   „0044 7911 123456”    → „+447911123456”
 *   „+40 0722 123 456”    → „+40722123456”  (0-ul în plus după prefix e scos)
 *
 * Șir gol → șir gol. Număr invalid → Error cu mesaj în română.
 */
export function toE164(input: string): string {
  const raw = input.trim()
  if (!raw) return ''
  let digits = raw.replace(/\D/g, '')
  let international = /^[^0-9]*\+/.test(raw)
  if (!international && digits.startsWith('00')) {
    international = true
    digits = digits.slice(2)
  }
  if (!international) {
    if (!digits.startsWith('0')) {
      throw new Error('Pentru un număr din străinătate scrie și prefixul țării, de ex. +39 347 123 4567.')
    }
    digits = '40' + digits.slice(1)
  } else if (digits.startsWith('400')) {
    digits = '40' + digits.slice(3)
  }
  if (digits.startsWith('40') && digits.length !== 11) {
    throw new Error('Un număr românesc are 10 cifre (07xx xxx xxx). Pentru alte țări scrie prefixul, de ex. +39…')
  }
  if (!/^[1-9]\d{7,14}$/.test(digits)) {
    throw new Error('Verifică numărul de telefon: prefixul țării și numărul, cel mult 15 cifre.')
  }
  return '+' + digits
}

/** „+40 722-123-456”, „0722 123 456” → „40722123456” (format cerut de wa.me: fără „+”). */
export function normalizePhone(phone: string): string {
  let digits = phone.replace(/\D/g, '')
  if (digits.startsWith('00')) digits = digits.slice(2)
  if (digits.startsWith('0')) digits = '40' + digits.slice(1) // număr românesc fără prefix
  return digits
}

/** Textul exact care pleacă pe WhatsApp: mesajul + link-ul absolut, dacă există. */
export function waText(message: string, link?: string | null): string {
  // `link` e o cale relativă din `notifications.link` (ex. /fisa/abc); o facem absolută.
  // Doar căi din aplicație: un „//alt-site” sau „https://…” ar trimite părintele în afara ei.
  return link && /^\/(?![/\\])/.test(link) ? `${message}\n${new URL(link, window.location.origin).href}` : message
}

export function waLink(phone: string, message: string, link?: string | null): string {
  return `https://wa.me/${normalizePhone(phone)}?text=${encodeURIComponent(waText(message, link))}`
}
