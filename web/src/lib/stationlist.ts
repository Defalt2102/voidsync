/** What the directory of radio stations answers, made usable. Only text, tested in test/songs.test.ts. */
export interface Station { id: string; name: string; url: string; cover: string | null; country: string; about: string }

const https = (u: unknown) => (typeof u === 'string' && /^https:\/\/\S+$/.test(u) && u.length <= 500 ? u : null)
/** How it's sent, which says nothing about the music: "(128k MP3)" or "320k" at the end. */
const NOISE = /\s*[[(][^\])]*\b(\d+\s*k(bps|bit\/s)?|mp3|aac\+?)(?!\w)[^\])]*[\])]|\s+\d{2,3}\s*k(bps)?$/gi
/** Only what every browser plays, over a secure connection. */
export function clean(rows: any[]): Station[] {
  const seen = new Set<string>()
  return rows.flatMap(r => {
    const url = https(r?.url_resolved), name = String(r?.name ?? '').replace(/[_\s]+/g, ' ').replace(NOISE, '').trim().slice(0, 120)
    if (!url || !name || r.hls === 1 || !/^(MP3|AAC|AAC\+)$/.test(r.codec) || seen.has(name.toLowerCase()) || seen.has(url)) return []
    seen.add(name.toLowerCase()); seen.add(url)
    return [{ id: String(r.stationuuid), name, url, cover: https(r.favicon), country: String(r.countrycode ?? '').slice(0, 2), about: String(r.tags ?? '').split(',').map(t => t.trim()).filter(Boolean).slice(0, 3).join(', ') }]
  })
}
