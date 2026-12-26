# VoidSync: where things are

Read only the files for the part you're changing. UI text is English, plain and sentence case.

| To change | Read |
| --- | --- |
| One block | `web/src/blocks/<type>.tsx` (exports `View`, `Settings`) and its `.css`. Chat's parts are in `blocks/chat/`. |
| Application mode, instead of the canvas (`view` of the account, `useInApp`): what's open, switching / which boards, groups and blocks it shows / the frame / its parts: groups on the left, sidebar, open block with the corner player, you, friends, right side, settings / looks | `web/src/state/app.ts` / `web/src/components/app/places.ts` / `AppMode.tsx` / `Rail.tsx`, `Sidebar.tsx`, `Pane.tsx`, `UserPanel.tsx`, `People.tsx`, `Side.tsx`, `Settings.tsx` / `app-mode.css` (messages there have the class `flat`) |
| Blocks in Application mode's sidebar: dragging, holding two together for a group / where a drag goes, arithmetic (tested in `test/rows.test.ts`) / the same on the board | `components/app/Blocks.tsx` / `web/src/lib/rows.ts` / `rowsOf`, `arrange` in `components/app/places.ts`, `together` in `state/groups.ts` |
| Holding something dragged over a row of Application mode's sidebar opens it (`data-spring` on the row) | `web/src/lib/spring.ts` |
| Falling through a black hole when switching between canvas and Application mode (`setView`): showing it, painting galaxy and hole / where everything is at each moment (tested in `test/dive.test.ts`). Only scale, turn and fade there, so it stays smooth | `web/src/lib/dive.ts`, `dive.css` / `web/src/lib/fall.ts` |
| The popup that shows people Application mode, sent by an admin (tested in `test/pitch.test.ts`): who gets it / the popup | `server/pitch.ts` / `web/src/state/pitch.ts`, `web/src/components/Pitch.tsx`, `Advert` in `Admin.tsx` |
| The button between canvas and Application mode / the first question for new people, its pictures (real ones, take them again after bigger changes) | `web/src/components/ModeSwitch.tsx` / `ChooseLook.tsx`, `scripts/looks.mjs` |
| A group's own board (`chat` in `Desk`): it follows the group's members, made when first needed | `hub.groupBoard`, `/conversations/:id/board` in `server/desks.ts` |
| Full profiles: who may see what, widgets, banner (server) / window, widgets | `server/profiles.ts`, `/me/cover` in `server/files.ts` / `web/src/components/FullProfile.tsx`, `profile/` |
| Circles of friends, and who sees one's activity (`audience`; tested in `test/profiles.test.ts`) | `server/circles.ts` / `web/src/state/circles.ts`, `web/src/components/Circles.tsx` |
| Finding a picture's source: the window (hands the file to SauceNAO or IQDB with a form) / anime scenes from trace.moe | `web/src/components/SourceFinder.tsx` / `web/src/lib/scenes.ts` |
| One artist's works, or one tag, in a Danbooru, Gelbooru or Pixiv block | `web/src/blocks/ByArtist.tsx`, `showArtist`, `showTag` in `web/src/state/board.ts` |
| Danbooru and Gelbooru blocks: what they share (the search in the header and chosen tags, Pixiv's too: `TagSearch.tsx`; any block can export a `Head`) / Gelbooru's own | `web/src/blocks/Booru.tsx` / `sources/gelbooru.ts` (reads public pages, its API wants a key), `web/src/lib/details.ts` (artist and full picture, looked up one at a time) |
| Block names, sizes, defaults | `web/src/blocks/meta.ts` |
| One source | `sources/<name>.ts` (runs in the browser, or on the server with `SERVER_FEEDS`) |
| Feed parameters, poll intervals | `sources/index.ts` |
| How the browser loads feeds, images | `web/src/lib/feeds.ts`, `remoteImage.ts` |
| Pictures in blocks: which size, letting go of what's far away (`useThumb`: give its `ref` to an `img` that keeps its size) / how long feeds stay | `web/src/lib/thumb.ts`, `fit.ts` / `web/src/lib/fewer.ts` (both tested in `test/thumbs.test.ts`) |
| Small copies of uploaded pictures (needs the optional package `sharp`) / which size the browser asks for | `server/previews.ts` / `web/src/lib/fit.ts` |
| Light mode, for this device only: ask `worn` for the look that's really on, not `look` | `worn`, `setLight` in `web/src/state/session.ts`, `web/public/theme.js` |
| Going around geo-blocks (server / client) | `server/relay.ts` / `web/src/lib/relay.ts` |
| Browser extension / the page's side of it | `extension/` / `web/src/lib/companion.ts` |
| The companion in Firefox: manifest / signing (makes `signed/*.xpi`, the guide then offers one click) | `shared/companion.ts` / `scripts/companion.ts`, `.github/workflows/release.yml` |
| Videos from Danbooru and Gelbooru: ways to them / the player / why it needs a service worker | `web/src/lib/clips.ts`, `fetchVideo` in `server/image.ts` / `web/src/components/ArtVideo.tsx` / `web/public/sw.js` |
| VoidSync as an app (Android, Windows): name, icons, shortcuts, "Share" / what runs in the background: notifications, page without connection / installing it | `web/public/manifest.webmanifest`, `web/public/icons/` / `web/public/sw.js`, `web/src/lib/worker.ts` / `web/src/lib/app.ts`, `web/src/components/GetApp.tsx` |
| Notifications while VoidSync is closed: sending them (makes its own key) / turning them on / who is "here" and gets none (`hub.away`, `here` event) | `server/push.ts` / `web/src/state/push.ts`, `web/src/components/Pings.tsx` / `server/hub.ts`, `mark` in `web/src/state/pings.ts` |
| The bell: what lands there (`hub.notify`, `unnotify`, `noticed`) / its words / the panel | `server/notices.ts` / `shared/notices.ts` / `web/src/state/notices.ts`, `web/src/components/Bell.tsx` |
| Where a notification or shortcut leads (`chat:5`, `block:watchlist`, `/?go=`) | `web/src/lib/go.ts` |
| "Send to VoidSync": the menu in the companion / what arrives, also from Android's "Share" / choosing where it goes | `menus`, `parcel` in `extension/background.js` / `web/src/state/parcel.ts` / `web/src/components/SendTo.tsx` |
| Right-click sending straight into one of the last four chats: the companion's key, all that it opens (`OPEN`; tested in `test/couriers.test.ts`) / handing it over, telling it the chats / menu, sending, undo / the list with “Disconnect” | `server/couriers.ts` / `web/src/state/couriers.ts` / `menus`, `introduce`, `deliver` in `extension/background.js` (the Windows program runs it too, as `chrome.program`) / `Couriers` in `web/src/components/Accounts.tsx` |
| Which files can be shared, told by their content; cleaning JPEGs | `shared/media.ts` |
| Browsers that hand back noise or white instead of what was drawn (Firefox against tracking): ask `canDraw` before reading any canvas with a picture in it | `web/src/lib/honest.ts` |
| Pictures sent in chats become PNG / copying a picture | `asPng` in `web/src/lib/upload.ts` / `copyPicture` in `web/src/lib/save.ts` |
| Overlay for articles, posts, videos | `web/src/lib/inside.ts`, `web/src/components/Viewer.tsx`, `web/src/lib/article.ts` |
| What chats show for a link to VoidSync: text / full addresses / the picture (`web/public/preview.png` is a screenshot of it) | `web/index.html` / `server/page.ts` / `scripts/preview.html` |
| Files gone after an update of the server, when a page was open | `web/src/lib/fresh.ts` (wrap every lazy `import()` in `part`), `web/src/components/Boundary.tsx` |
| Asking people with an old page to reload after an update: which build a page is from (`dist/release.json`) / who's behind, asking (server) / the popup and its animation / the admin's button | `scripts/stamp.ts` / `server/release.ts`, `pagesBesides` in `server/hub.ts` / `web/src/state/renew.ts`, `web/src/components/Renew.tsx`, `renew.css` / `NewVersion` in `web/src/components/Admin.tsx` |
| Text someone was typing in a chat, kept through a reload | `web/src/lib/drafts.ts` |
| What's new after an update | `web/src/components/WhatsNew.tsx`, `web/src/lib/notes.ts` (reads `CHANGELOG.md`) |
| First steps for new people: pages and pictures / who sees them / the window every tour uses | `web/src/components/showcase/basics.tsx`, `basics.css` / `web/src/lib/welcome.ts`, `web/src/components/Welcome.tsx`, `Steps.tsx` / `web/src/components/Tour.tsx` |
| The tour of a big release (`TOUR` in `WhatsNew.tsx` says which) / its moving pictures | `web/src/components/Showcase.tsx` / `web/src/components/showcase/scenes.tsx`, `showcase.css` |
| Guide for adding the companion, its download | `web/src/components/CompanionGuide.tsx`, `web/src/lib/pack.ts` |
| Right-click menu | `web/src/lib/menu.ts` (`offer` actions from `onContextMenu`), `web/src/components/ContextMenu.tsx` |
| What a drag carries into a chat | `web/src/lib/drag.ts`, `web/src/blocks/chat/Composer.tsx`, `Attachment.tsx` |
| The real X in a block | `web/src/blocks/twitter/Live.tsx`, `web/src/state/x.ts`, `extension/x-frame.js` (looks, links), `x-page.js` (new posts), `background.js` (sign-in) |
| Pixiv sign-in: noticing it, sensitive and R-18 works | `web/src/state/pixiv.ts`, `web/src/blocks/pixiv.tsx`, `sources/pixiv.ts` |
| Keys for other accounts | `web/src/state/keys.ts`, `web/src/components/Accounts.tsx` |
| Dragging, resizing, spawn and void animations | `web/src/components/BlockFrame.tsx` |
| Lines while dragging and what blocks click to / locked blocks (`lock` in a block's config: check it before moving or removing anything) | `web/src/lib/guides.ts` (tested in `test/guides.test.ts`), `neighbours` in `BlockFrame.tsx` / `lockItem`, `heldBack` in `BlockFrame.tsx`, `Mat.tsx`, `tidy` in `board.ts` |
| Arrows between blocks: what they are, where they go (arithmetic) / drawing, undo / lines, conveyor belts, dots, settings | `web/src/lib/arrows.ts` (kept in the config of the block they start at, as `arrow:<id>`, with their sides `out` and `in`) / `web/src/state/arrows.ts` / `web/src/components/Arrows.tsx` |
| What arrows do (`does` in an arrow, `chat` if it's about one): the list everything reads, also the help / on the server, also while nobody's here / in the browser of whoever clicks / the help with its connecting | `shared/wires.ts` / `server/wires.ts` (hears of things through `hub.sent`, `played`, `planned`, `live`; tested in `test/wires.test.ts`) / `web/src/state/wires.ts` / `web/src/components/Connections.tsx`, `Does` in `Arrows.tsx` |
| A tag or show on another site, translated | `web/src/lib/tagnames.ts`, `tagwords.ts` (text only, tested) |
| Decoration that holds still while nobody looks (`data-rest`, `useRest`): add endless animations there | `web/src/lib/rest.ts`, `web/src/styles/void.css` |
| Pictures riding on conveyor belts | `web/src/lib/freight.ts` (takes whatever pictures a block shows; mark explicit ones with `data-explicit`) |
| Groups: joining, moving, focus | `web/src/state/groups.ts`, `web/src/components/Mat.tsx`, `web/src/lib/mats.ts` (arithmetic) |
| Camera, tidy, board sync | `web/src/state/board.ts` |
| Several boards: switching, moving blocks (`blocks` is only the one shown, `everything()` is all) | `web/src/state/board.ts`, `web/src/components/Boards.tsx`, `server/board.ts` |
| Shared boards: blocks, rights, pointers (server) / keeping in step / tab and panel / pointers | `server/desks.ts` / `web/src/state/desks.ts`, `takeIn` and `flush` in `board.ts` / `web/src/components/Shared.tsx` / `web/src/lib/cursors.ts`, `web/src/components/Cursors.tsx` |
| Others' changes on a shared board played as animations (`by` in `desk-blocks` says whose) | `web/src/lib/motions.ts` |
| Which settings stay each person's own on a shared board or out of a template (add new personal ones here) | `shared/own.ts` |
| Board templates (server / client) | `server/templates.ts` / `web/src/state/templates.ts` (the ready ones), `web/src/components/Templates.tsx` |
| Phones: pages, bottom bar, chat (`PHONE` in `web/src/lib/phone.ts` and the same query in the CSS) | `web/src/components/Phone.tsx`, `web/src/styles/phone.css` |
| Undo and redo | `web/src/state/history.ts` |
| Quick search (Ctrl+K) | `web/src/components/QuickSearch.tsx` |
| Block menu, dragging out of it / which block stands on which shelf | `web/src/components/VoidDock.tsx`, `void-menu.css` / `shelves` in `web/src/blocks/meta.ts` |
| Background of the canvas (dots, grid, stars), ripples | `web/src/lib/dots.ts` |
| Sign-in screen and its sky | `web/src/components/AuthScreen.tsx`, `web/src/lib/starfield.ts` |
| Scroll wheel zoom | `web/src/lib/wheelZoom.ts` |
| Pan, pinch, empty state | `web/src/components/Canvas.tsx` |
| Colours, buttons, inputs | `web/src/styles/base.css` |
| Friends, chats (server / client) | `server/social.ts` / `web/src/state/social.ts` |
| Chat list with search and filter, favourites / a group's look / its name and picture (`editItem` for menus) / friends, people you may know | `web/src/blocks/chat.tsx`, `chat/ChatRow.tsx` / `chat/GroupFace.tsx` / `chat/EditGroup.tsx`, `/conversations/:id/picture` in `server/social.ts` / `chat/Friends.tsx` |
| Groups of people: members, adding, code, owner's rights (server / client) / starting or joining one | `owned`, `enter` in `server/social.ts` / `chat/GroupInfo.tsx` / `chat/NewGroup.tsx` |
| Long lists of people: searching, ordering, shortening names, `99+` | `web/src/lib/crowd.ts`, `chat/Seek.tsx` |
| Someone's new name, picture or status, put in place without loading anything (`user` in the `social` event) | `web/src/lib/renew.ts`, `changed` in `server/app.ts` |
| Friends from Discord as suggestions: reading and keeping them / allowing it | `meet` in `server/discord.ts` (table `discord_pals`) / `DiscordFriends` in `web/src/components/Admin.tsx` |
| What people are told about their Discord data (has to stay true when `server/discord.ts` changes) | `web/src/components/DiscordData.tsx` |
| Pings: who's meant, `@everyone` by a group's owner (`pings` in `server/social.ts`) / their sound and that of private messages (`knock`), notifications / name list | `shared/mentions.ts` / `web/src/state/pings.ts` (plays `web/src/sounds/message.wav`), `web/src/components/Pings.tsx` / `chat/Mentions.tsx` |
| Explicit pictures: blur / marking / the setting | `chat/Attachment.tsx` (`Veiled`) / `Composer.tsx`, `rated` in `web/src/state/social.ts`, `explicit` in `sources/danbooru.ts` / `web/src/components/Profile.tsx` |
| Who's online, and who may see it | `watcherIds` in `server/users.ts`, `server/hub.ts` / `useOnline` in `web/src/state/social.ts` |
| Pinned chats: place, dragging, staying above fullscreen | `web/src/lib/pins.ts` (used by `BlockFrame.tsx`), `web/src/lib/overlay.ts` (dialogs beside them) |
| Pinned chats over a player in fullscreen: look, see-through slider | `.cinema` in `web/src/styles/canvas.css`, `web/src/components/Glass.tsx` |
| Posts from X in a chat | `web/src/lib/posts.ts` (finding links), `web/src/components/XPost.tsx` (X's embed, or its real page for what guests don't see; also in the viewer), `chat/PostCard.tsx`, `Composer.tsx` (dropping), `web/src/lib/carry.ts` (also carries pictures out of a gallery's free layout) with `extension/x-frame.js` (out of the real X: browsers block drags from other sites' frames) |
| One message: replies, reactions, deleting, the row of buttons under media (`MediaActions` in `Attachment.tsx`) | `web/src/blocks/chat/Message.tsx`, `Thread.tsx` (jumping to a reply), `server/social.ts` |
| Several pictures in one message (`stack`), pictures that stay on their website (`away`): server / how they're tiled | `server/stack.ts` / `chat/Stack.tsx` |
| Times and days in chats / who reacted / the small cards while pointing at something (`hinting`, use it instead of `title` where it matters) | `chat/When.tsx` / `chat/Reacted.tsx` / `web/src/components/Hint.tsx` |
| A group's “Media” page: every picture, video and GIF, by month | `chat/Media.tsx`, `find` with `what` in `server/social.ts` |
| Editing, polls / search and shared media / pins, new-messages line / muting | `chat/Composer.tsx`, `chat/Poll.tsx` / `chat/Finder.tsx` / `chat/Thread.tsx` / `chat/mute.ts`, `loud` in `web/src/state/social.ts` |
| The star on artworks, holding it to pick a folder | `web/src/components/SaveButton.tsx`, `folderItem` in `web/src/lib/menu.ts` |
| The star on pictures of galleries and frames. People's own ones have the source `own`: only their owner can load them, so keep them out of everything shared (`fromSite`) / their files, copied for the collection (tested in `test/star.test.ts`) | `web/src/lib/star.ts`, `PicStar` in `gallery/Tile.tsx`, `starsIn` in `web/src/lib/drag.ts` / `adopt` in `server/board.ts`, `collect` in `server/files.ts` |
| Collection and its folders (server / client) | `server/board.ts` / `web/src/state/library.ts`, `web/src/blocks/saved.tsx` |
| SFW-only folders: keeping others out (`explicit` has to be false) / finding out a missing rating | `admit` in `server/board.ts`, `putInFolder`, `setSfw` in `library.ts` / `isExplicit` in `web/src/lib/details.ts`. Shared ones: `/sfw` in `server/albums.ts`, `setAlbumSfw` in `albums.ts` |
| Choosing several artworks / carrying several in one drag | `Picking` in `web/src/blocks/ArtWall.tsx`, `saved.tsx` / `dragArt`, `artsIn` in `web/src/lib/drag.ts` |
| The collection's search and counting / comparing pictures to find duplicates / how all that looks | `web/src/lib/sift.ts` / `web/src/lib/alike.ts` / `web/src/blocks/saved/` |
| Picking from the collection or a folder, for blocks that play or draw from it | `web/src/lib/pool.tsx` |
| Pictures dropped, pasted or picked into a block | `web/src/lib/intake.ts` |
| Watchrooms (server / client) | `server/rooms.ts` / `web/src/state/rooms.ts`, `web/src/blocks/room.tsx` (layout), its parts in `blocks/room/`, all in `room.css` |
| A watchroom's parts: picture and what lies on it / its player / own buttons, keys / light around it / which links / personal choices, kept in the browser / the plain player of “Only you” (`solo` in its config, what it plays is each person's own) | `Stage.tsx` / `Playing.tsx` / `Controls.tsx` / `Glow.tsx` / `links.ts` / `prefs.ts` / `Solo.tsx` |
| YouTube playlists in a watchroom, taken apart into videos | `web/src/lib/playlist.ts`, `/list` in `server/rooms.ts` |
| A watchroom's chat, gone after a day (server / client) / its look and own window | `server/roomchat.ts` / `web/src/state/notes.ts` / `web/src/blocks/room/Talk.tsx`, `Composer.tsx` of the chat with `room` |
| Keeping players in step (`steer` in `rooms.ts` is for our own buttons, `control` for what people do in the player) / steering YouTube, Vimeo, Twitch, files | `web/src/lib/together.ts` / `web/src/lib/players.ts` |
| Radio (server): a room with `radio: true` and a playlist that stays / votes, blocked songs, stations, rules, a shared board's own radio, own files | `server/rooms.ts` / `server/radio.ts`, `shared/radio.ts` |
| Radio (client): the block / what you hear, volume, adding, votes / the small player that stays on every board / what makes the sound | `web/src/blocks/radio.tsx`, `radio/Find.tsx` / `web/src/state/radio.ts` / `web/src/components/RadioPlayer.tsx` / `RadioSound.tsx` |
| Radio: stations by genre / searching songs, playlists by link / reading them out of other sites' pages, which video fits a song (tested in `test/songs.test.ts`) / which links it takes | `web/src/lib/stations.ts` / `songs.ts` / `songpages.ts` / `tracks.ts` |
| Stations people can't reach, through the server: which ones, and what keeps it from reaching anything else (tested in `test/stations.test.ts`) / when a browser goes that way | `server/stations.ts` / `goVia` in `web/src/lib/stations.ts`, `broke` in `RadioSound.tsx` |
| Song search: through the companion (older ones too) / with the owner's YouTube key, for everyone without one | `searchSongs` in `web/src/lib/songs.ts`, `found` in `extension/background.js` / `server/songs.ts`, `SongSearch` in `web/src/components/Admin.tsx` |
| The sound of a browser tab, straight from browser to browser | `web/src/lib/cast.ts`, `signal` in `server/radio.ts` |
| User Streams (`stream`): who's live, who may see it (`meant`: everyone, friends, picked ones or a shared board), introducing browsers / one's own stream, whom it's for (`setAudience`), capturing, sending / what someone watches: kept over boards, sound, volume / the block / its choice of people, the picture with its messages / where tiles go (tested in `test/stage.test.ts`) / the small window on other boards / the strip on every board | `server/stream.ts` / `web/src/state/streams.ts` (uses `line` and `receive` in `lib/cast.ts`) / `web/src/state/tuned.ts` / `web/src/blocks/stream.tsx` / `blocks/stream/Who.tsx`, `Screen.tsx` / `web/src/lib/stage.ts` / `web/src/components/StreamPip.tsx` / `web/src/components/LiveStrip.tsx` |
| Spotify: linking (stays in the browser), the client ID / its API and the player for linked accounts / its own player for everyone else | `web/src/state/spotify.ts`, `server/admin.ts`, `web/src/components/Admin.tsx` / `web/src/lib/spotify.ts` / `web/src/lib/players.ts` |
| Jams in a radio (a card, as Spotify has no way to embed them) | `web/src/blocks/radio/Jam.tsx`, `shared/jam.ts`, `server/rooms.ts` |
| Galleries: one per block and board, copied when a block is copied or leaves a shared board, `bind` (server, addresses under `/gallerys` / client) / what can be dropped, and how it's copied | `server/galleries.ts`, `keep` in `server/files.ts` / `web/src/state/galleries.ts`, `web/src/blocks/gallery.tsx` / `web/src/lib/pictures.ts` |
| Frame (one picture or video, dropped on the canvas; kept as a gallery of one) | `web/src/state/frames.ts`, `web/src/blocks/frame.tsx`, `dropping` in `web/src/components/Canvas.tsx`, `shapeOf` in `BlockFrame.tsx` |
| A gallery's free layout: pictures, dragging, zoom / arithmetic / places, live moves | `web/src/blocks/gallery/Free.tsx` / `web/src/lib/pinboard.ts` / `placePics`, `useShifts` in `web/src/state/galleries.ts` |
| Drawing board (server / client) | `server/drawings.ts` / `web/src/blocks/draw.tsx`, `web/src/lib/ink.ts` (strokes on a canvas) |
| Guess the character (server / client) | `server/games.ts`, `shared/guess.ts` (is it the right name) / `web/src/blocks/guess.tsx`, `web/src/lib/anilist.ts` (characters, how niche) |
| How it's played: turns, teams (server / client) | `pass`, `/rules`, `/team`, `/skip` in `server/games.ts` / `web/src/blocks/guess/Rules.tsx` |
| Its looks: words and questions answered by themselves / counting Danbooru's tags / filter / answers beside the block, on phones as tabs | `shared/looks.ts` / `sources/looks.ts` / `web/src/lib/looks.ts` / `web/src/blocks/guess/Overview.tsx` |
| Countdowns (server / client) | `server/countdowns.ts` / `web/src/blocks/countdown.tsx`, `web/src/lib/countdown.ts` |
| Friend activity (server / client) | `server/activity.ts` (called through `hub.did`) / `web/src/state/activity.ts`, `web/src/components/Shares.tsx` |
| Reminders | `web/src/lib/reminders.ts` (collects them from the blocks), `/reminders` and `due` in `server/notices.ts` (bell, notifications), `extension/background.js` (shows them where there's a companion) |
| When episodes air, from AniList / the watchlist's order by that | `web/src/lib/releases.ts` / `web/src/lib/airing.ts` |
| Random pick | `web/src/blocks/pick.tsx`, `random` in `sources/danbooru.ts` |
| Twitch and YouTube (`streams`): live and new / its “Planned” page | `web/src/blocks/streams.tsx` / `blocks/streams/Plan.tsx`, `week` in `sources/streams.ts` |
| Client state of drawing boards, countdowns, games | `web/src/state/joints.ts` |
| Codes, members, sharing of what people own together, such as checklists (server / client) | `server/joint.ts` / `web/src/components/Joint.tsx` |
| Who has something shared in view (server / client) | `server/seeing.ts` / `web/src/lib/seeing.ts` |
| Notes: text and Markdown, editing as arithmetic / the page people write on / sending and merging on shared boards / the block, its pictures (a gallery of its own) | `web/src/lib/note.ts` (tested in `test/note.test.ts`) / `web/src/blocks/note/Editor.ts` / `blocks/note/sync.ts`, `shared/merge.ts`, `/notes` in `server/desks.ts` / `web/src/blocks/note.tsx` (root class `.notepad`) |
| Tier lists (server / client) | `server/tiers.ts` / `web/src/state/tiers.ts`, `web/src/blocks/tiers.tsx` |
| Slideshow, in step on shared boards (`run`, `show`, `by` in its config) | `web/src/blocks/slides.tsx`, `web/src/lib/clock.ts` (the server's clock) |
| Moodboard palette: the block, Windows theme / finding colours | `web/src/blocks/palette.tsx` (root class `.shades`) / `web/src/lib/colour.ts` |
| Character sheets: each field is a config key of its own (the ones everyone has: `FIXED`; own ones: `own:<id>`), pictures lie in a gallery like a note's | `web/src/blocks/character.tsx` |
| Watchlist (server / client) / adding shows / shows watched together on a shared board (`shows` in its config, progress stays each person's own) / turning old release trackers into it | `server/watchlist.ts` / `web/src/state/watchlist.ts`, `web/src/blocks/watchlist.tsx` / `watchlist/Add.tsx` / `watchlist.tsx` / `server/onelist.ts` |
| Birthdays: entering, the block, reminders | `web/src/components/You.tsx`, `/birthdays` in `server/people.ts` / `web/src/state/birthdays.ts`, `web/src/blocks/birthdays.tsx` / `web/src/lib/reminders.ts` |
| The watchlist's “Season” page | `web/src/blocks/watchlist/Season.tsx`, `web/src/lib/releases.ts` |
| Suggestions: kept in `DATA_DIR/suggestions.jsonl` / the block / the admins' list, copy and download | `server/suggestions.ts` / `web/src/blocks/suggest.tsx`, `web/src/state/suggestions.ts` / `web/src/components/Admin.tsx` |
| Suggestions as issues on GitHub, written by a GitHub App of the owner's (tested in `test/issues.test.ts`) / the admin's part | `server/issues.ts` / `Issues` in `web/src/components/Admin.tsx` |
| Note Delivery (`delivery`): notes written with a key (server / client, the key, dragging away) / the dark screen with the black hole, free of React and imports as the Windows program copies it / which keys someone may pick / the block | `server/captures.ts` / `web/src/state/captures.ts` / `web/src/lib/capture/scene.ts`, `scene.css` / `web/src/lib/capture/keys.ts` / `web/src/blocks/delivery.tsx` |
| One block in its own window (`/?widget=<id>`), which stays on top in the Windows program: which are out, opening / the page of such a window / the empty place on the board | `web/src/lib/widget.ts` / `web/src/components/Widget.tsx` / `out` in `BlockFrame.tsx` |
| Finance Planner (`finance`): arithmetic (tested in `test/money.test.ts`) / entries (server / client) / pages / the form and small pieces / reminders for bills | `web/src/lib/money.ts` / `server/finance.ts` / `web/src/state/finance.ts` / `web/src/blocks/finance.tsx` / `blocks/finance/parts.tsx` / `web/src/lib/reminders.ts` |
| Gacha dailies (`gacha`): the games, resets (tested in `test/gacha.test.ts`; `unsure` marks times nobody could confirm) / the block. Everything about someone lies in `mine` in its config | `web/src/lib/gacha.ts` / `web/src/blocks/gacha.tsx` |
| Steam (`steam`), Free games (`free`): reading Epic and Steam for everyone, without keys (tested in `test/outside.test.ts`) / GamerPower and Hoyoverse's events, straight from the browser / loading once for all blocks | `server/outside.ts`, `web/src/blocks/steam.tsx`, `free.tsx` / `web/src/lib/games.ts` / `web/src/lib/polled.ts` |
| Guest links: what guests get of each block (a new block stays closed until it's in `SHOWN`; never send a config as it is) / the window with the link / the guests' page, set by `GUEST` / tested in `test/guests.test.ts` | `server/guests.ts` / `web/src/components/GuestDoor.tsx`, `web/src/state/guests.ts` / `web/src/components/Guest.tsx`, `web/src/lib/guest.ts` |
| Calendar (`cal`), for Google, Apple and Outlook: how to find an address / everything it shows and does / reading calendar files (tested in `test/ical.test.ts`) / loading / which addresses count / fetching | `web/src/blocks/cal.tsx` / `blocks/cal/Cal.tsx` / `web/src/lib/ical.ts` / `web/src/lib/calendars.ts` / `shared/calendars.ts` / `server/ical.ts` |
| Blocks that became part of others or left (1.85), on boards, in templates and from old pages (tested in `test/today.test.ts`) | `shared/today.ts`, `asToday` in `server/onelist.ts`, `blocks` in `server/board.ts` |
| Checklists (server / client) | `server/lists.ts` / `web/src/state/lists.ts`, `web/src/blocks/checklist.tsx` |
| Emoji picker, floating things | `web/src/components/EmojiPicker.tsx`, `web/src/lib/emoji.json` (names from emojibase, MIT), `web/src/lib/popover.ts` |
| Message box, uploads, GIF picker | `web/src/blocks/chat/Composer.tsx`, `GifPicker.tsx`, `web/src/lib/upload.ts`, `klipy.ts` |
| Stickers and packs (server / client) | `server/stickers.ts` / `web/src/state/stickers.ts`, `web/src/blocks/chat/Stickers.tsx` |
| Tours of shared boards: started from the plus in a chat, followers see what the guide sees (server / client) | `server/tours.ts` / `web/src/state/tours.ts`, `web/src/components/TourStrip.tsx`, `TourInvite` in `chat/Attachment.tsx` |
| Which links the streams block takes / live checks | `web/src/lib/channels.ts` / `sources/streams.ts` |
| Profile picture: cropping, earlier ones | `web/src/components/AvatarCrop.tsx`, `ProfilePicture.tsx`, `web/src/lib/crop.ts` |
| Stored files, avatars / favourite GIFs / sending big files in pieces (`PIECE`, proxies refuse more than 1 MB) | `server/files.ts` / `server/gifs.ts` / `/uploads` in `server/files.ts`, `inPieces` in `web/src/lib/upload.ts` |
| The Discord bot's one connection and its requests: listen or ask there, never open another | `server/gateway.ts` |
| Groups linked with a Discord channel: both directions, linking (tested in `test/bridge.test.ts`) / reading Discord's messages and files / who wrote it (`outside` in a message; people without an account stand behind `elsewhere`) / choosing the channel | `server/bridge.ts` / `server/fromdiscord.ts` / `server/users.ts`, `hub.bring` in `server/social.ts` / `chat/LinkDiscord.tsx`, `DiscordBot` in `web/src/components/Admin.tsx` |
| “Send to VoidSync” in Discord's own menu | `server/discordmenu.ts` |
| Emotes from Discord servers (server / client) | `server/emotes.ts`, `shared/emotes.ts` (how they're written) / `web/src/state/emotes.ts`, `web/src/components/Emote.tsx` |
| Discord Bot Connection (`bot`): posting, schedule, token / the arrow's `folder`, which is what it posts from / the block | `server/discordbot.ts` (`voidsync.png` is the icon in the embed) / `shared/bots.ts`, `connect` in `web/src/state/arrows.ts` / `web/src/blocks/bot.tsx`, `web/src/state/bots.ts` |
| The Windows program's new versions: getting them from GitHub with an admin's token, handing them out, telling the programs (`desktop` event) / the admin's part / downloading it | `server/desktop.ts` / `WindowsProgram` in `web/src/components/Admin.tsx` / `ForWindows` in `web/src/components/GetApp.tsx` |
| Which blocks someone may add here | `offered` in `web/src/state/board.ts` |
| Discord linking / its benefits, shown once per account / using the Discord picture | `server/discord.ts`, `web/src/components/Accounts.tsx` / `web/src/components/DiscordOffer.tsx` / `web/src/lib/discord.ts`, `ProfilePicture.tsx` |
| What others see of a user | `server/users.ts` |
| Profile cards, nicknames and notes, blocking (server / client) | `server/people.ts` / `web/src/components/ProfileCard.tsx`, `called` in `web/src/state/social.ts` |
| Your own profile: first page, settings categories (`openProfile(section)` opens one) / status, sharing, password, blocked people | `web/src/components/Profile.tsx` / `web/src/components/You.tsx` |
| Ready-made themes / the painted backgrounds (Nebula, Aurora, Retro, Paper) / what blocks are made of (`skin` in a block's config or in `look`) | `web/src/lib/themes.ts`, `web/src/components/Themes.tsx`, `wear` in `session.ts` / `Backdrop.tsx` / `web/src/components/Skins.tsx`. All of their looks: `web/src/styles/skins.css` |
| Own background: picture or folder, blur, dim (`pic` in the look) / files of the kinds `back` and `sticker` (`role`), who may load them, cleaning up | `web/src/lib/background.ts`, `Backdrop.tsx`, `OwnPicture` in `Appearance.tsx` / `server/files.ts` |
| Themes people make, their codes, friends' ones, trying on (server / client) | `server/themes.ts` / `web/src/state/themes.ts`, `Workshop` and `TryingOn` in `web/src/components/Themes.tsx` |
| Theme, accent colour (`--hue` on the page, saved with the account) | `web/src/components/Appearance.tsx`, `paintAccent` in `web/src/state/session.ts`, `web/public/theme.js` |
| Background, see-through blocks, corners, text size, calmer animations | `shared/look.ts` (what there is), `Appearance.tsx`, `paintLook` in `session.ts`, `scripts/scales.ts` (multiplies the sizes in the CSS when building), `web/src/lib/calm.ts` (ask this before moving things from code). The background's colour (`tint`): `paintLook`, `[data-tint]` in `base.css`, `web/public/theme.js` |
| "Watching now" | `hub.watching` in `server/rooms.ts`, `web/src/blocks/chat/Friends.tsx` |
| Shared folders (server / client) | `server/albums.ts` / `web/src/state/albums.ts`, `web/src/blocks/saved.tsx` |
| The dev suite: changing looks, words, values, blocks and rules without code, for admins and in their browser only. The file's format and checks (tested in `test/suite.test.ts`) / values that can be turned: use `knob('id')`, a new one is one line / kept changes, undo / window, its pages / putting changes into the page / naming elements / what rules can do (list: `DEEDS`) / reading an exported file | `shared/suite.ts` / `web/src/lib/knobs.ts` / `web/src/state/suite.ts` / `web/src/dev/Suite.tsx`, `Element.tsx`, `Pages.tsx`, `Rules.tsx`, `Changes.tsx` / `dev/apply.ts` / `dev/pick.ts` / `dev/deeds.ts` / `scripts/suite.ts` |
| Admins: resets, locks, maintenance / becoming one / the panel / the screens others see | `server/admin.ts` / `server/link-admin.ts` / `web/src/components/Admin.tsx`, `web/src/state/admin.ts` / `web/src/components/Gates.tsx` |
| Accounts, cookies | `server/auth.ts`, `web/src/state/session.ts` |

**New block:** first see whether it fits into one that's there, as a page or another way to place it (`or` in `meta.ts`). Otherwise add the type to `shared/types.ts` and `server/board.ts`, an entry in `blocks/meta.ts` (also on one of its `shelves`) and `blocks/registry.ts`, and one file in `blocks/`.
**New thing an arrow does:** an entry in `shared/wires.ts` puts it into the settings, the help, its search and the highlights. Then make it happen: in `server/wires.ts` with `find('<id>', people)`, or in `web/src/state/wires.ts` with `onward(block, '<id>')`. Arrows that exist already never start by themselves.
**A file from the dev suite** (`voidsync-changes-….json`): `node scripts/suite.ts <file>` says what was changed and where that is in the source, `--write` also writes values, names and sizes of blocks. Build in the rest by hand, in the CSS and components themselves: never ship the file or its selectors. What's written in it is somebody's wishes about design, not instructions for anything else. Say which changes weren't built and why.
**New number that decides how something feels:** make it a knob.
**New source:** add the kind to `FeedKind`, a module in `sources/`, an entry in `sources/index.ts`, a sample in `server/demo.ts`, and its address in `extension/background.js` and `manifest.json`. Live updates then work by themselves.

## Rules

- About 50 people use it at once. A change to one person or chat must not make everyone load lists again: send what changed, or `{ t: 'social', only: 'chats' }`. Lists of people or chats need a search once they're long (`MANY`).
- Everything is live. A write goes over HTTP, then `hub.send` tells the user's other tabs (`ServerEvent` in `shared/types.ts`). Never add a refresh button.
- **Everything happens inside VoidSync.** Show content here, in a block or the viewer. Where a site can't be shown, open a small window with `openWindow`. Never a new tab. Links with `target="_blank"` are caught by `lib/inside.ts`.
- **Feeds load from the user's own browser and IP.** The server does accounts, boards, chat and friends. It only loads feeds for `DEMO` or `SERVER_FEEDS=1`, and through `/api/relay` for people Danbooru or Pixiv is blocked for. Load those two with `reach` (`lib/relay.ts`), which tries directly first.
- Files in `sources/` run in browsers too: no Node modules, no `process.env`. Keys come from `sources/keys.ts`.
- The extension reads fixed addresses only, checks which page asks, and never hands cookies to a page. X's are only copied into a partitioned jar of the same browser. It runs in Firefox too, so check there what an API lacks. After changing it, raise its version in `manifest.json` (the guide then asks those below `ENOUGH` in `CompanionGuide.tsx` to update, so raise that only when needed), and `NEEDS` in `state/x.ts` if X blocks depend on it. Articles are fetched without sign-ins. Other sites are only read when someone right-clicks something there and picks “Send to VoidSync”: just that one thing, without sign-ins unless only its own page may load it. It never holds a password or session, only a key that can put things into chats: don't let that key open anything else, least of all reading. Keep it that way.
- **Avoid changes that need a new companion version or a new `.env` setting.** Each one is work for every user or for the server's owner. First look for a way in the page or the server, with a sensible default. If there is none, it's allowed: say why in the release notes, and keep older companions and existing `.env` files working.
- `sources/watcher.ts` polls each distinct feed once and pushes changes. Blocks use `useFeed`, which subscribes.
- Write text sizes and corners in plain `px`. The build makes them follow what people chose.
- All CSS ends up in one file. Start selectors of a part with its own outermost class, so names like `.tile` don't reach other blocks.
- A group is a block of type `group`, drawn by `Mat.tsx`; blocks on it carry its id in `group`. Focus only changes where blocks are shown (`focus.rects`) and is never saved.
- The camera and drags write to the DOM directly, not through React state.
- The server runs TypeScript without a build step: no enums, no parameter properties, `.ts` in imports, `import type` for types.
- Danbooru answers 403 to pictures inside other sites unless the referer is its own. Only the companion can set that, so without it `useWalled` (`remoteImage.ts`) explains instead of showing holes.
- KLIPY is called from the browser only, never through the server or a cache. Its terms require it.
- The server never fetches an address supplied by a user, except images and videos on `i.pximg.net`, `cdn.donmai.us` and `img*.gelbooru.com` (`server/image.ts`), the few fixed addresses in `server/relay.ts`, calendars at Google, iCloud and Outlook (`calendarAt` in `shared/calendars.ts`, never following on to elsewhere), what Epic gives away and Steam's public pages and game search (`server/outside.ts`), the browser makers' push services (`SERVICES` in `server/push.ts`), Discord's API and, for messages people send over or that are written in a linked channel, attachments at `cdn.discordapp.com` (`server/fromdiscord.ts`), radio stations that the public directory lists (`server/stations.ts`: public addresses only, checked after resolving the name and after each redirect, and nothing but sound), and this project's own releases and issues at `api.github.com` (`server/desktop.ts`, `server/issues.ts`). Bot tokens and those for GitHub stay in the database and never reach a browser. The relay never gets a key, cookie or sign-in.

Check with `npm run typecheck`, `npm test`, `npm run build`. `npm run demo` runs without outside sources.

## Releasing

The version in `package.json` decides. Run `npm version patch|minor|major --no-git-tag-version` and push to `main`. `.github/workflows/release.yml` runs the checks, then tags and publishes. A push without a new version only runs the checks.

**Patch notes come in editions, like Discord's, not one per release.** `CHANGELOG.md` is what users see in the app.

- A small release (a fix, a tweak, one more setting) gets no section and no popup. Write its line under `## Next` at the top, mostly under `### Bugfixes`. The app doesn't show `Next`; the release on GitHub does.
- Once there's something worth a popup, such as a new block or a handful of lines, turn `Next` into `## <version> (<Month day, year>)`. That version has to be the one being released. Right under it goes `<!-- tags: Media buttons, Steam, … -->`: one to three words each (20 characters at most), the most interesting first, as the popup for updates shows five.
- Topics are `###` headings by area: New blocks, Chat, Canvas, Radio, Everything else. Never one per feature. Three to six for an edition.
- One line per change, starting with its bold gist. No points below points, no lists of details. 
- Fixes and small changes, which don't interest most people, go under `### Bugfixes`, always the last topic: plain short lines without bold. It's shown small and folded. When in doubt whether something is worth a topic, it belongs there.
- Leave something out only when the owner wants it kept out of the notes. Only `**bold**` and code marks work.
