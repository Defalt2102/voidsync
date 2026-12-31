/** What VoidSync gets from Discord, what it keeps and who sees it. Has to match server/discord.ts, server/discordroom.ts and server/discordwatch.ts: change them together. */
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
      <dd>Your banner or profile colour, and your picture if you use it here. {friends ? 'Discord friends who are here can be suggested to you, and you to them, even if only one of you shares their list.' : 'If friend suggestions are turned on, Discord friends who share their list can see that you’re here.'} Your Discord name is only for you, except in linked channels, see below.</dd>
      <dt>Your messages on Discord</dt>
      <dd>Only two kinds ever arrive here. A message you pick with “Send to VoidSync” goes where you send it. And an admin can link a group here with a Discord channel: what anyone writes in that channel then also shows in the group, with their Discord name and picture. If you’re in that group too, it shows as yours, so people there can tell which Discord account is yours. What you write in such a group goes to the channel too, with your name and profile picture from here. The channel and the group both say that they’re linked.</dd>
      <dt>/watch on Discord</dt>
      <dd>Opens the watchroom of a channel and posts a card there: the watchroom’s name, what’s on, how many are in it, and a link to join. Everyone in that channel sees it. It only names you, as you’re called here, if you’ve turned on “Show which watchroom or radio I’m in”. VoidSync keeps the ID of the channel and of the card, to keep it up to date.</dd>
      <dt>VoidSync inside Discord</dt>
      <dd>Only if you open it there. Discord then confirms who you are and which channel you’re in. VoidSync keeps the ID of that channel with its watchroom, so everyone there ends up in the same one. If you have no account here, it asks before making one.</dd>
      <dt>Never asked for</dt>
      <dd>Your private messages, the list of your servers, your email address or password.</dd>
      <dt>When you unlink</dt>
      <dd>All of this is deleted here. Messages stay in their chats, and a picture you took over stays until you change it.</dd>
    </dl>
  )
}
