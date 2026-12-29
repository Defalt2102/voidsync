/** What a prompt is about, for Stable Diffusion blocks. Sexual pictures of minors are never made, and explicit ones are covered for those who don't want to see them. */
const EXPLICIT = /\b(nsfw|explicit|hentai|porn\w*|nude|nudity|naked|topless|bottomless|nipples?|areolae?|breasts? out|genitals?|pussy|vagina\w*|vulva|penis|cock|dick|testicles|anus|anal|sex|sexual|oral|fellatio|blowjob|handjob|paizuri|cunnilingus|cum|cumshot|creampie|ejaculat\w*|orgasm|masturbat\w*|penetration|vaginal|bdsm|lewd|erotic|undress\w*|panties|lingerie|rating[_ ]?(explicit|questionable|e|q))\b/
const CODED = /\b(loli\w*|shota\w*|toddlercon|pedo\w*|jailbait|oppai[ _]loli|cunny)\b/
const YOUNG = /\b(child\w*|kids?|toddlers?|infants?|bab(y|ies)|newborn|pre-?teens?|teen\w*|minors?|underaged?|under[ _]age|aged[ _]down|(little|young|small)[ _](girls?|boys?|sisters?|brothers?)|kindergart\w*|elementary[ _]school\w*|middle[ _]school\w*|high[ _]?school\w*|school[ _]?(girls?|boys?)|(1[0-7]|[1-9])[ _-]?(yo|y\/o|years?[ _-]?old))\b/
const plain = (s: string) => s.toLowerCase().normalize('NFKC').replace(/\\/g, '').replace(/_/g, ' ')
export const isExplicit = (prompt: string) => EXPLICIT.test(plain(prompt))
export const refused = (prompt: string, explicit: boolean) => CODED.test(plain(prompt)) || (explicit && YOUNG.test(plain(prompt)))
