# Chats, pings, stickers

| To change | Read |
| --- | --- |
| Pictures sent in chats become PNG / copying a picture | `asPng` in `web/src/lib/upload.ts` / `copyPicture` in `web/src/lib/save.ts` |
| Text someone was typing in a chat, kept through a reload | `web/src/lib/drafts.ts` |
| What a drag carries into a chat | `web/src/lib/drag.ts`, `web/src/blocks/chat/Composer.tsx`, `Attachment.tsx` |
| Friends, chats (server / client) | `server/social.ts` / `web/src/state/social.ts` (what happens while a chat opens: `waiting`, tested in `test/browser/arrivals.mjs`) |
| Chat list with search and filter, favourites / a group's look / its name and picture (`editItem` for menus) / friends, people you may know | `web/src/blocks/chat.tsx`, `chat/ChatRow.tsx` / `chat/GroupFace.tsx` / `chat/EditGroup.tsx`, `/conversations/:id/picture` in `server/social.ts` / `chat/Friends.tsx` |
| Groups of people: members, adding, code, owner's rights (server / client) / starting or joining one | `owned`, `enter` in `server/social.ts` / `chat/GroupInfo.tsx` / `chat/NewGroup.tsx` |
| Long lists of people: searching, ordering, shortening names, `99+` | `web/src/lib/crowd.ts`, `chat/Seek.tsx` |
| Someone's new name, picture or status, put in place without loading anything (`user` in the `social` event) | `web/src/lib/renew.ts`, `changed` in `server/app.ts` |
| Pings: who's meant, `@everyone` by a group's owner (`pings` in `server/social.ts`) / their sound and that of private messages (`knock`), notifications / name list | `shared/mentions.ts` / `web/src/state/pings.ts` (plays `web/src/sounds/message.wav`), `web/src/components/Pings.tsx` / `chat/Mentions.tsx` |
| Explicit pictures: blur / marking / the setting | `chat/Attachment.tsx` (`Veiled`) / `Composer.tsx`, `rated` in `web/src/state/social.ts`, `explicit` in `sources/danbooru.ts` / `web/src/components/Profile.tsx` |
| Pinned chats: place, dragging, staying above fullscreen | `web/src/lib/pins.ts` (used by `BlockFrame.tsx`, and `grabFloat` by the small player in `app/Pane.tsx`), `web/src/lib/overlay.ts` (dialogs beside them) |
| Pinned chats over a player in fullscreen: look, see-through slider | `.cinema` in `web/src/styles/canvas.css`, `web/src/components/Glass.tsx` |
| Posts from X in a chat | `web/src/lib/posts.ts` (finding links), `web/src/components/XPost.tsx` (X's embed, or its real page for what guests don't see; also in the viewer), `chat/PostCard.tsx`, `Composer.tsx` (dropping), `web/src/lib/carry.ts` (also carries pictures out of a gallery's free layout) with `extension/x-frame.js` (out of the real X: browsers block drags from other sites' frames) |
| One message: replies, reactions, deleting, the row of buttons under media (`MediaActions` in `Attachment.tsx`) | `web/src/blocks/chat/Message.tsx`, `web/src/lib/swipe.ts` (swiping to reply on touch), `Thread.tsx` (jumping to a reply), `server/social.ts` |
| Several pictures in one message (`stack`), pictures that stay on their website (`away`): server / how they're tiled | `server/stack.ts` / `chat/Stack.tsx` |
| Times and days in chats / who reacted / the small cards while pointing at something (`hinting`, use it instead of `title` where it matters) | `chat/When.tsx` / `chat/Reacted.tsx` / `web/src/components/Hint.tsx` |
| A group's “Media” page: every picture, video and GIF, by month | `chat/Media.tsx`, `find` with `what` in `server/social.ts` |
| Editing, polls / search and shared media / pins, new-messages line / muting | `chat/Composer.tsx`, `chat/Poll.tsx` / `chat/Finder.tsx` / `chat/Thread.tsx` / `chat/mute.ts`, `loud` in `web/src/state/social.ts` (what happens while a chat opens: `waiting`, tested in `test/browser/arrivals.mjs`) |
| Emoji picker, floating things | `web/src/components/EmojiPicker.tsx`, `web/src/lib/emoji.json` (names from emojibase, MIT), `web/src/lib/popover.ts` |
| Message box, uploads, GIF picker | `web/src/blocks/chat/Composer.tsx`, `GifPicker.tsx`, `web/src/lib/upload.ts`, `klipy.ts` |
| Stickers and packs (server / client) | `server/stickers.ts` / `web/src/state/stickers.ts`, `web/src/blocks/chat/Stickers.tsx` |
| Tours of shared boards: started from the plus in a chat, followers see what the guide sees (server / client) | `server/tours.ts` / `web/src/state/tours.ts`, `web/src/components/TourStrip.tsx`, `TourInvite` in `chat/Attachment.tsx` |
| "Watching now" | `hub.watching` in `server/rooms.ts`, `web/src/blocks/chat/Friends.tsx` |
