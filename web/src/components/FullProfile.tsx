/** The full profile: a card on the left, and what someone put on it or did lately on the right. One's own is changed right here. */
import { lazy, Suspense } from 'react'
import { create } from 'zustand'
import type { User } from '../../../shared/types.ts'
import { part } from '../lib/fresh.ts'

export const useProfile = create<{ open: User | null; editing: boolean }>(() => ({ open: null, editing: false }))
export const showProfile = (open: User, editing = false) => useProfile.setState({ open, editing })
const Window = lazy(() => part(() => import('./profile/Window.tsx')))
export function FullProfile() { const open = useProfile(s => s.open); return open ? <Suspense fallback={null}><Window key={open.id} user={open} /></Suspense> : null }
