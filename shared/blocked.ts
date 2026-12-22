/**
 * Every tag VoidSync blocks, in one line. All blocks, your own collection and the activity check it, and nothing else does. Chats and shared folders don't.
 * Add your own at the end, separated by commas. A tag here is gone at every rating, for everyone, with no switch in the app.
 * Upper and lower case, spaces and underscores make no difference. `*` stands for anything: `spider*` also blocks `spider_web`.
 * On Pixiv, where tags are free text, a word also counts inside a longer tag. Japanese, Chinese and Korean ones do everywhere.
 * The tags for minors stay: test/blocked.test.ts fails without them, and then nothing is released.
 */
export const BLOCKED_TAGS = 'loli, lolicon, oppai_loli, shota, shotacon, toddlercon, toddler, baby, infant, child, children, female_child, male_child, kid, kids, young, preteen, minor, underage, aged_down, age_regression, kodomo_doushi, kindergarten_uniform, elementary_school_student, grade_schooler, elementary_school, elementaryschool, middle_school, middleschool, high_school, highschool, js, js1, js2, js3, js4, js5, js6, jc, jc1, jc2, jc3, jk, jk1, jk2, jk3, ロリ, ろり, ショタ, しょた, 幼女, 幼児, 幼稚園, 園児, 児童, 女児, 男児, 赤ちゃん, 子供, 子ども, こども, 小学, 中学, 高校, 女子高生, 男子高生, 未成年, 低学年, ペド, 萝莉, 蘿莉, 正太, 로리, 쇼타'

const plain = (tag: string) => tag.normalize('NFKC').toLowerCase().replace(/[_\s]+/g, ' ').trim()
/** Reads such a line. Only tests need another one than the above. */
export function reader(line: string) {
  const all = [...new Set(line.split(',').map(plain).filter(t => /[^*\s]/.test(t)))], latin = all.filter(t => /^[\x20-\x7e]+$/.test(t)), other = all.filter(t => !latin.includes(t))
  const any = (tags: string[]) => tags.map(t => t.replace(/[.+?^${}()|[\]\\/-]/g, '\\$&').replace(/\*+/g, '.*')).join('|') || '(?!)'
  const exact = new RegExp(`^(?:${any(latin)})$|${any(other)}`), words = new RegExp(`(?<![a-z0-9])(?:${any(latin)})(?![a-z0-9])|${any(other)}`)
  const has = (tag: string, free = false) => (free ? words : exact).test(plain(tag))
  return {
    /** `free` is for Pixiv, see above. */
    isBlocked: has,
    artBlocked: (a: { source: string; tags: string[] }) => a.tags.some(t => has(t, a.source === 'pixiv')),
    /** The blocked tag someone is searching for, if any. Leaving one out with a minus is fine. */
    blockedIn: (search: string) => search.split(/\s+/).find(w => w && !w.startsWith('-') && has(w.replace(/^~/, ''))),
    /** For sites that can leave tags out of a search themselves. */
    without: latin.filter(t => !t.includes('*')).slice(0, 80).map(t => `-${t.replace(/ /g, '_')}`),
  }
}
export const { isBlocked, artBlocked, blockedIn, without } = reader(BLOCKED_TAGS)
export const blockedText = (tag: string) => `“${tag.replace(/_/g, ' ')}” is blocked on this VoidSync.`
