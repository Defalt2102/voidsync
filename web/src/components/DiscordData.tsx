/** What VoidSync gets from Discord, what it keeps and who sees it. Has to match server/discord.ts: change both together. */
import { useSession } from '../state/session.ts'
import './discord-offer.css'

export function DiscordData() {
  const friends = useSession(s => s.features.discordFriends)
  return (
    <dl className="discord-data">
      <dt>Kept on this server</dt>
      <dd>Your Discord name and ID, picture, banner and profile colour, and a key from Discord that keeps them up to date while you’re online.</dd>
      <dt>Your friends list</dt>
      {friends ? <dd>Read when you link, then about once an hour while you’re online. VoidSync only keeps which of those friends have linked Discord here too. Discord also sends friend requests and people you’ve blocked. Those, and everyone who isn’t here, are dropped right away.</dd>
        : <dd>Not read right now. If friend suggestions are turned on here later, your list is only read after you allow it on Discord.</dd>}
      <dt>What others see</dt>
      <dd>Your banner or profile colour, and your picture if you use it here. {friends ? 'Discord friends who are here can be suggested to you, and you to them, even if only one of you shares their list.' : 'If friend suggestions are turned on, Discord friends who share their list can see that you’re here.'} Only you see your Discord name.</dd>
      <dt>Never asked for</dt>
      <dd>Your messages, servers, email address or password.</dd>
      <dt>When you unlink</dt>
      <dd>All of this is deleted here. A picture you took over stays until you change it.</dd>
    </dl>
  )
}
