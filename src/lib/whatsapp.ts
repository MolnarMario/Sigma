// Notificări WhatsApp fără API: un link wa.me deschide WhatsApp cu mesajul deja scris.
// Varianta „simulare explicită” acceptată de tema hackathonului; se poate înlocui ulterior
// cu WhatsApp Cloud API fără să schimbe tabelul `notifications`.

/** „0722 123 456”, „+40 722-123-456” → „40722123456” (format cerut de wa.me). */
export function normalizePhone(phone: string): string {
  let digits = phone.replace(/\D/g, '')
  if (digits.startsWith('00')) digits = digits.slice(2)
  if (digits.startsWith('0')) digits = '40' + digits.slice(1) // număr românesc fără prefix
  return digits
}

/** `link` e o cale relativă din `notifications.link` (ex. /fisa/abc); o facem absolută. */
export function waLink(phone: string, message: string, link?: string | null): string {
  const full = link ? `${message}\n${new URL(link, window.location.origin).href}` : message
  return `https://wa.me/${normalizePhone(phone)}?text=${encodeURIComponent(full)}`
}
