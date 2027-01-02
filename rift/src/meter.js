/** What the program takes, as a short text to paste somewhere. Numbers only: it knows processes, not what's in them. */
import { cpus, totalmem } from 'node:os'

const SERVICES = [[/network/i, 'Network'], [/audio/i, 'Sound'], [/video.?capture/i, 'Webcam'], [/storage/i, 'Storage']]
const KINDS = { Browser: 'Program', GPU: 'Drawing', Tab: 'Other pages' }
const nameOf = (m, named) => (m.type === 'GPU' ? KINDS.GPU : named.get(m.pid) ?? SERVICES.find(([r]) => r.test(`${m.serviceName} ${m.name}`))?.[1] ?? KINDS[m.type] ?? 'Other services')
/** One line for each part, from two readings `seconds` apart: how much of one processor core it took, and the memory it holds. */
export function table(before, after, seconds, named) {
  const was = new Map(before.map(m => [m.pid, m.cpu.cumulativeCPUUsage ?? 0])), all = new Map()
  for (const m of after) {
    const name = nameOf(m, named), one = all.get(name) ?? { cpu: 0, mb: 0, n: 0 }
    one.cpu += Math.max(0, (m.cpu.cumulativeCPUUsage ?? 0) - (was.get(m.pid) ?? 0)) / seconds * 100; one.mb += (m.memory.privateBytes ?? m.memory.workingSetSize) / 1024; one.n++
    all.set(name, one)
  }
  const rows = [...all].sort((a, b) => b[1].cpu - a[1].cpu || b[1].mb - a[1].mb), sum = k => rows.reduce((n, [, o]) => n + o[k], 0)
  return [...rows, ['Together', { cpu: sum('cpu'), mb: sum('mb'), n: sum('n') }]].map(([name, o]) => `${name}${o.n > 1 ? ` (${o.n})` : ''}: ${o.cpu.toFixed(1)} % of a core, ${Math.round(o.mb)} MB`)
}
/** `named` says which process is whose, `state` what was going on. */
export async function measure({ app, screen, named, state, seconds = 10 }) {
  const before = app.getAppMetrics(), began = performance.now()
  await new Promise(r => setTimeout(r, seconds * 1000))
  const after = app.getAppMetrics(), took = (performance.now() - began) / 1000, gpu = app.getGPUFeatureStatus(), on = k => (/^enabled/.test(gpu[k]) ? 'graphics card' : 'processor')
  return [
    `VoidSync Rift ${app.getVersion()}, ${process.platform}, ${cpus().length} cores, ${Math.round(totalmem() / 2 ** 30)} GB`, state,
    `Screens: ${screen.getAllDisplays().map(d => `${Math.round(d.size.width * d.scaleFactor)} × ${Math.round(d.size.height * d.scaleFactor)} at ${d.displayFrequency} Hz`).join(', ')}`,
    `Drawing on the ${on('gpu_compositing')}, playing video on the ${on('video_decode')}, sending video on the ${on('video_encode')}`, '', ...table(before, after, took, named),
  ].join('\n')
}
