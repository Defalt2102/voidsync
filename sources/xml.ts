import { XMLParser } from 'fast-xml-parser'

export const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', textNodeName: '#', parseTagValue: false, processEntities: true, htmlEntities: true })
export const list = (v: any): any[] => (v === undefined ? [] : Array.isArray(v) ? v : [v])
export const text = (v: any): string => String(typeof v === 'object' && v !== null ? v['#'] ?? '' : v ?? '').trim()
export const iso = (v: any) => { const d = new Date(text(v)); return Number.isNaN(+d) ? new Date(0).toISOString() : d.toISOString() }
export const isWeb = (u: string) => /^https?:\/\//.test(u)
export const stripHtml = (s: string) => s.replace(/<br\s*\/?>|<\/p>/gi, '\n').replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&#39;|&apos;/g, '’').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim()
