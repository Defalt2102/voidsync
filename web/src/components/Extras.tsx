/** Windows and panels nobody sees at first. They load right after the board is there, or at once when one is asked for: see `Later` in App.tsx. */
import { EditGroup } from '../blocks/chat/EditGroup.tsx'
import { CompanionGuide } from './CompanionGuide.tsx'
import { Connections } from './Connections.tsx'
import { DiscordOffer } from './DiscordOffer.tsx'
import { GuestDoor } from './GuestDoor.tsx'
import { Lightbox } from './Lightbox.tsx'
import { SendTo } from './SendTo.tsx'
import { SidePanel } from './SidePanel.tsx'
import { SourceFinder } from './SourceFinder.tsx'
import { Templates } from './Templates.tsx'
import { Viewer } from './Viewer.tsx'
import { WhatsNew } from './WhatsNew.tsx'

/** `small` is a block in its own window. */
export default function Extras({ small }: { small: boolean }) {
  return <><SidePanel /><Lightbox /><Viewer /><SendTo /><SourceFinder /><EditGroup />{!small && <><Templates /><GuestDoor /><WhatsNew /><Connections /><CompanionGuide /><DiscordOffer /></>}</>
}
