import '@fontsource-variable/onest'
import '@fontsource/dela-gothic-one/latin.css'
import './styles/base.css'
import './styles/canvas.css'
import './styles/skins.css'
import './styles/scenery.css'
import './styles/void.css'
import './styles/auth.css'
import './styles/overlays.css'
import './styles/phone.css'
import { lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import './lib/app.ts'
import { part } from './lib/fresh.ts'
import { INSTANCE } from './lib/discordframe.ts'
import { GUEST } from './lib/guest.ts'
import './lib/go.ts'
import './lib/rest.ts'
import './state/keys.ts'
import { boot } from './state/session.ts'

const root = createRoot(document.getElementById('root')!)
if (GUEST) { const Guest = lazy(() => part(() => import('./components/Guest.tsx').then(m => ({ default: m.Guest })))); root.render(<Suspense><Guest /></Suspense>) }
else if (INSTANCE) { const InDiscord = lazy(() => part(() => import('./components/InDiscord.tsx').then(m => ({ default: m.InDiscord })))); root.render(<Suspense><InDiscord /></Suspense>) }
else { void boot(); root.render(<App />) }
