/** Makes pages/icons.js, the names and icons of VoidSync's blocks for the dock: `node scripts/icons.mjs <a folder with VoidSync, installed>`. Only needed when VoidSync gets new blocks. Until then those have a plain icon. */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const from = process.argv[2], read = p => readFileSync(join(from, 'web/src', p), 'utf8')
const names = Object.fromEntries([...read('blocks/meta.ts').matchAll(/^ {2}(\w+): \{ name: '([^']+)'/gm)].map(m => [m[1], m[2]]))
const lucide = join(from, 'node_modules/lucide-react/dist/esm'), index = readFileSync(join(lucide, 'lucide-react.mjs'), 'utf8')
const draw = async name => {
  const file = index.match(new RegExp(`default as ${name}[ ,}].*from '(./icons/[\\w-]+\\.mjs)'`))[1], { __iconData: { node } } = await import(pathToFileURL(join(lucide, file)))
  return node.map(([tag, { key, ...a }]) => `<${tag} ${Object.entries(a).map(([k, v]) => `${k}="${v}"`).join(' ')}/>`).join('')
}
/** X's own, which is filled instead of drawn with lines. */
const X = read('blocks/XLogo.tsx').match(/<path d="([^"]+)"/)[1]
const all = {}
for (const [, type, icon] of read('blocks/registry.ts').matchAll(/^ {2}(\w+): load\((\w+),/gm)) all[type] = { name: names[type], icon: icon === 'XLogo' ? `<path fill="currentColor" stroke="none" d="${X}"/>` : await draw(icon) }
writeFileSync(join(import.meta.dirname, '..', 'pages', 'icons.js'), `/** Made by scripts/icons.mjs. The icons are Lucide's. */\nexport const BLOCKS = {\n${Object.entries(all).map(([k, v]) => `  ${k}: ${JSON.stringify(v)},`).join('\n')}\n}\n`)
