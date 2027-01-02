# Accounts, profiles, friends, admins, Discord

| To change | Read |
| --- | --- |
| Full profiles: who may see what, widgets, banner (server) / window, widgets | `server/profiles.ts`, `/me/cover` in `server/files.ts` / `web/src/components/FullProfile.tsx`, `profile/` |
| Decorations, effects, frames, name styles: the list and its text form (`User.flair`) / panel beside the profile, trying on / around pictures, around profiles, canvas effects (`draw.ts`, the larger ones in `shows/`, what they draw with in `stage.ts`), names (`Named` instead of a bare name, textures in `names/`). A new one: a name in `shared/flair.ts`, then its drawing | `shared/flair.ts` / `web/src/components/flair/Picker.tsx`, `web/src/state/flair.ts` / `Deco.tsx` (the elaborate ones in `drawn.tsx`, with the shapes of `art.tsx`), `Frame.tsx` (the drawn ones in `Ornate.tsx`, with helpers that follow the edge of any profile), `Effect.tsx`, `Named.tsx`, `Worn.tsx` in `web/src/components/flair/`. The popup of 1.93.0 that shows them on oneself: `Debut.tsx` there, opened by `WhatsNew.tsx` |
| Circles of friends, and who sees one's activity (`audience`; tested in `test/profiles.test.ts`) | `server/circles.ts` / `web/src/state/circles.ts`, `web/src/components/Circles.tsx` |
| Keys for other accounts | `web/src/state/keys.ts`, `web/src/components/Accounts.tsx` |
| Friends from Discord as suggestions: reading and keeping them / allowing it | `meet` in `server/discord.ts` (table `discord_pals`) / `DiscordFriends` in `web/src/components/Admin.tsx` |
| What people are told about their Discord data (has to stay true when `server/discord.ts` changes) | `web/src/components/DiscordData.tsx` |
| A status that ends by itself | `Ends` in `web/src/components/You.tsx`, `due` in `server/focus.ts` |
| Who's online, and who may see it | `watcherIds` in `server/users.ts`, `server/hub.ts` / `useOnline` in `web/src/state/social.ts` |
| Friend activity (server / client) | `server/activity.ts` (called through `hub.did`) / `web/src/state/activity.ts`, `web/src/components/Shares.tsx` (the anime kind comes from `server/watchlist.ts`, never from an import; tested in `test/profiles.test.ts` and `test/browser/activity.mjs`). Banners of Twitch channels: `web/src/lib/streamers.ts` |
| Codes, members, sharing of what people own together, such as checklists (server / client) | `server/joint.ts` / `web/src/components/Joint.tsx` |
| Who has something shared in view (server / client) | `server/seeing.ts` / `web/src/lib/seeing.ts` |
| Birthdays entered by hand, only for yourself (`own`) | `/birthdays` in `server/people.ts`, `Entry` in `web/src/blocks/birthdays.tsx`, tested in `test/browser/birthdays.mjs` |
| Profile pictures on messages that go to Discord | `server/faces.ts` (they're emojis of the application) |
| Birthdays: entering, the block, reminders | `web/src/components/You.tsx`, `/birthdays` in `server/people.ts` / `web/src/state/birthdays.ts`, `web/src/blocks/birthdays.tsx` / `web/src/lib/reminders.ts` |
| Suggestions: kept in `DATA_DIR/suggestions.jsonl` / the block / the admins' list, copy and download | `server/suggestions.ts` / `web/src/blocks/suggest.tsx`, `web/src/state/suggestions.ts` / `web/src/components/Admin.tsx` |
| Suggestions as issues on GitHub, written by a GitHub App of the owner's (tested in `test/issues.test.ts`) / the admin's part | `server/issues.ts` / `Issues` in `web/src/components/Admin.tsx` |
| Profile picture: cropping, earlier ones | `web/src/components/AvatarCrop.tsx`, `ProfilePicture.tsx`, `web/src/lib/crop.ts` |
| The Discord bot's one connection and its requests: listen or ask there, never open another | `server/gateway.ts` |
| Groups linked with a Discord channel: both directions, linking (tested in `test/bridge.test.ts`) / reading Discord's messages and files / who wrote it (`outside` in a message; people without an account stand behind `elsewhere`) / choosing the channel | `server/bridge.ts` / `server/fromdiscord.ts` / `server/users.ts`, `hub.bring` in `server/social.ts` / `chat/LinkDiscord.tsx`, `DiscordBot` in `web/src/components/Admin.tsx` |
| “Send to VoidSync” in Discord's own menu, and what registers commands there | `server/discordmenu.ts` |
| “/watch” in Discord: the channel's watchroom and its live card (tested in `test/watchcommand.test.ts`) / the link behind “Join”, `room:CODE` | `server/discordwatch.ts` / `web/src/lib/go.ts`, tested in `test/browser/watch-link.mjs` |
| VoidSync inside Discord, as an Activity: signing in there (a cookie of its own, `enter` in `auth.ts`), one watchroom per channel, who may frame the page / the page / whether it runs there, YouTube's address there / setting it up (tested in `test/discordroom.test.ts` and `test/browser/discord.mjs`) | `server/discordroom.ts` / `web/src/components/InDiscord.tsx` / `web/src/lib/discordframe.ts` / `docs/discord-activity.md` |
| Emotes from Discord servers (server / client) | `server/emotes.ts`, `shared/emotes.ts` (how they're written) / `web/src/state/emotes.ts`, `web/src/components/Emote.tsx` |
| Discord Bot Connection (`bot`): posting, schedule, token / the arrow's `folder`, which is what it posts from / the block | `server/discordbot.ts` (`voidsync.png` is the icon in the embed) / `shared/bots.ts`, `connect` in `web/src/state/arrows.ts` / `web/src/blocks/bot.tsx`, `web/src/state/bots.ts` |
| Discord linking / its benefits, shown once per account / using the Discord picture | `server/discord.ts`, `web/src/components/Accounts.tsx` / `web/src/components/DiscordOffer.tsx` / `web/src/lib/discord.ts`, `ProfilePicture.tsx` |
| What others see of a user | `server/users.ts` |
| Profile cards, nicknames and notes, blocking (server / client) | `server/people.ts` / `web/src/components/ProfileCard.tsx`, `called` in `web/src/state/social.ts` |
| Your own profile, the first page / the settings: their pages, order and search words, the same in the side panel and in Application mode (`openProfile(page)` opens one; tested in `test/browser/settings-fit.mjs`) / status, sharing, password, blocked people | `web/src/components/Profile.tsx` / `web/src/components/SettingsPages.tsx` / `web/src/components/You.tsx` |
| Admins: resets, locks, maintenance / becoming one / the panel / the screens others see | `server/admin.ts` / `server/link-admin.ts` / `web/src/components/Admin.tsx`, `web/src/state/admin.ts` / `web/src/components/Gates.tsx` |
| Accounts, cookies | `server/auth.ts`, `web/src/state/session.ts` |
