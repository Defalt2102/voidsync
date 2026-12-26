/** Puts what waits under "Next" in CHANGELOG.md into an edition. How they're written: docs/releasing.md. */
export const next = (md: string) => md.match(/^## Next\n([\s\S]*?)(?=^## |(?![\s\S]))/m)?.[1].trim() ?? ''
export function edition(md: string, version: string, tags: string[], day: Date): string {
  const waiting = next(md), long = tags.filter(t => !t || t.length > 20)
  if (!waiting) throw new Error('Nothing waits under "## Next" in CHANGELOG.md.')
  if (tags.length < 3 || long.length) throw new Error(long.length ? `Too long for a tag, 20 characters at most: ${long.join(', ')}` : 'An edition needs at least three tags.')
  const date = day.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
  return md.replace(/^## Next\n[\s\S]*?(?=^## |(?![\s\S]))/m, () => `## ${version} (${date})\n<!-- tags: ${tags.join(', ')} -->\n\n${waiting}\n\n`)
}
