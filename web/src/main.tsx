import '@fontsource-variable/onest'
import '@fontsource/dela-gothic-one/latin.css'
import './styles/base.css'
import './styles/canvas.css'
import './styles/skins.css'
import './styles/void.css'
import './styles/auth.css'
import './styles/overlays.css'
import './styles/phone.css'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import './lib/app.ts'
import './lib/go.ts'
import './lib/rest.ts'
import './state/keys.ts'
import { boot } from './state/session.ts'

void boot()
createRoot(document.getElementById('root')!).render(<App />)
