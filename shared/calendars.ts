/** Which addresses are a calendar's own file at Google, Apple or Microsoft. Nothing else is ever fetched, see server/ical.ts. */
export type CalKind = 'gcal' | 'applecal' | 'outlookcal'
const PLACES: Record<CalKind, RegExp[]> = {
  gcal: [/^https:\/\/calendar\.google\.com\/calendar\/ical\/[\w.%@+-]{3,300}\/(public|private-[0-9a-f]{16,64})\/(basic|full)\.ics$/],
  applecal: [/^https:\/\/p\d{1,3}-(caldav|calendars)\.icloud\.com\/published\/2\/[\w-]{20,400}$/],
  outlookcal: [/^https:\/\/outlook\.live\.com\/owa\/calendar\/[\w.@/-]{20,400}\/calendar\.ics$/, /^https:\/\/outlook\.office(365)?\.com\/owa\/calendar\/[\w.@/-]{20,400}\/(reach)?calendar\.ics$/],
}
/** The address as it's fetched and whose it is, or null. People copy it with webcal:// at times, and Outlook's comes as a page too. */
export function calendarAt(raw: string): { kind: CalKind; url: string } | null {
  const url = raw.trim().replace(/^(webcals?|http):\/\//i, 'https://').replace(/(\/owa\/calendar\/.+\/(?:reach)?calendar)\.html$/, '$1.ics')
  if (url.includes('..')) return null
  for (const [kind, list] of Object.entries(PLACES)) if (list.some(p => p.test(url))) return { kind: kind as CalKind, url }
  return null
}
