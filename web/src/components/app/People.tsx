/** Friends, in the middle. Everything about them comes from the chat block. */
import { UsersRound } from 'lucide-react'
import { Friends } from '../../blocks/chat/Friends.tsx'
import { open } from '../../state/app.ts'
import '../../blocks/chat.css'

export const People = () => (
  <section className="app-friends chat"><header className="app-head"><UsersRound size={18} /><h2>Friends</h2></header><div className="people"><Friends onOpen={id => open({ kind: 'chat', id })} /></div></section>
)
