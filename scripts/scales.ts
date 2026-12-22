/**
 * Lets people choose the text size and how round corners are: every size in the CSS is multiplied by --type or --round when it's built.
 * So the CSS itself stays readable, and new blocks take part without doing anything.
 */
import type { Plugin } from 'vite'

const px = /(?<![\w.-])(\d*\.?\d+)px\b/g
export function scaled(css: string) {
  return css
    .replace(/([;{\s]font-size:\s*)([^;}!]*?px[^;}!]*?)(\s*!important)?(?=\s*[;}])/g, (all, a, size, last) => (size.includes('var(--type)') ? all : `${a}calc((${size}) * var(--type))${last ?? ''}`))
    // As in `font: 600 15px/1.4 family`.
    .replace(/([;{\s]font:\s*(?:\w+\s+)?)([^;}/]*px[^;}/]*)\//g, (all, a, size) => (size.includes('var(--type)') ? all : `${a}calc((${size}) * var(--type))/`))
    // Pills stay pills, and hairlines aren't corners.
    .replace(/(border(?:-\w+)*-radius:)([^;}]*)/g, (_, a, value) => a + value.replace(px, (p: string, n: string) => (+n >= 5 && +n < 60 ? `calc(${p} * var(--round))` : p)))
}
export const scales = (): Plugin => ({ name: 'scales', enforce: 'pre', transform: (code, id) => (/\.css($|\?)/.test(id) && !id.includes('node_modules') ? { code: scaled(code), map: null } : undefined) })
