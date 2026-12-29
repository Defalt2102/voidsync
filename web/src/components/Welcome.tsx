/** The first steps, for new people: the basics, then the tricks that are easy to miss (Steps.tsx). Again from the profile, the quick search and the release notes. */
import { lazy, Suspense } from 'react'
import { part } from '../lib/fresh.ts'
import { useInLine } from '../state/queue.ts'
import { useUI } from '../state/ui.ts'

const Steps = lazy(() => part(() => import('./Steps.tsx')))
export function Welcome() { return useInLine('steps', useUI(s => s.welcome)) ? <Suspense fallback={null}><Steps /></Suspense> : null }
