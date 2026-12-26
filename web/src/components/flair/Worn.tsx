/** Someone's effect and frame around a profile. Loaded once somebody wears one. */
import { lazy, memo, Suspense } from 'react'
import { readFlair } from '../../../../shared/flair.ts'
import { part } from '../../lib/fresh.ts'

const Effect = lazy(() => part(() => import('./Effect.tsx'))), Frame = lazy(() => part(() => import('./Frame.tsx')))
export const Worn = memo(({ flair, k, r, only, idles }: { flair?: string; k?: number; r?: number; only?: 'effect'; idles?: boolean }) => {
  const { effect, frame } = readFlair(flair)
  return <Suspense fallback={null}>{effect && <Effect {...effect} idles={idles} />}{frame && !only && <Frame {...frame} k={k} r={r} />}</Suspense>
})
