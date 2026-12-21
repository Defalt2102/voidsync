# Release notes

## 1.10.0

- **Groups:** put a mat on your canvas and drag blocks onto it. Move the mat, and everything on it moves along. Drag a block off to take it out.
- **Focus on a group:** its blocks spread evenly over your screen and everything else is dimmed. Press Escape or Leave focus, and everything is back where it was.
- **Make one** from the void, by right-clicking a block, or by holding Shift and dragging across the canvas around some blocks.
- Right-click a mat to tidy, rename, colour or ungroup it. Double-click its name to rename it.
- Tidy up keeps groups together.

## 1.9.0

- **The VTuber streams block is now the Streams block.** Add any YouTube, Twitch or Kick channel by its link, and see who's live, what's next and the newest videos. A click plays it in your video block. No Holodex key needed.
- **Links to single videos** from YouTube, Twitch, Vimeo, Niconico and Bilibili can go on the list too.
- The video player now plays **Kick**, **Bilibili** and whole YouTube channels.
- **Crop your profile picture** when you upload it: move, zoom, turn and mirror it. Animated GIFs can stay animated.
- **Your last 10 profile pictures** are kept in your profile, only for you. Go back to one with a click, or delete it for good.
- **Danbooru's "Image didn't load":** Danbooru blocks its pictures inside other websites, so they only work with the companion. The block now says so and helps you set it up.
- With the companion, a picture that fails is tried again by itself.
- **The companion has a new version**, which it needs to see who's live. VoidSync shows you how to update.

## 1.8.0

- **New block: Checklist.** Make a list, then send it to a chat or give friends its code. Everyone on it sees entries and ticks as they happen
- Drag entries into order, paste several lines to add them all at once, and see who ticked what
- **Reply to a message.** Point at a message and press the arrow, or right-click it. Click the quote to jump to the original, however old it is
- **React with emoji.** Any emoji, with search. Click a reaction to join in or take yours back
- The message box has an emoji button too

## 1.7.0

- **Share the whole post, not just the picture.** Artwork dragged into a chat now brings its title, artist and tags. Everyone in the chat can open it, follow the artist or tags, and save it
- News, streams and posts can be dragged into a chat too
- **A right-click menu made for VoidSync.** Save, share, download or copy a picture, follow its artist, duplicate or remove a block, or add one right where you clicked. Text boxes keep the browser's menu, and so does Shift with a right-click
- **Adding the companion is much easier.** A short guide opens by itself: download, open one page, drag the file onto it. It then connects on its own
- A new companion comes with this version. The guide helps you replace the old one

## 1.6.0

- **Your real X feed, right in a block.** Sign in on x.com with your normal account, then scroll your timeline, like, reply and watch videos here. No API key needed
- X blocks can show your own timeline, the accounts you follow in VoidSync, or chosen accounts and hashtags together in one live search
- New posts load by themselves while you're at the top of the feed. When you've scrolled down, nothing moves
- **Update the companion for this.** Your profile has the steps

## 1.5.0

- **Feeds now load from your own browser and connection**, no longer from the VoidSync server, which only handles accounts, boards, chat and friends
- **New: the VoidSync companion**, a small extension for Chrome, Edge, Brave and Opera. Danbooru, Pixiv, X, YouTube and news need it. Set it up in your profile
- Use your own accounts: sign in to Pixiv and X in your browser, or add a Danbooru, Holodex or X API key in your profile. Keys stay in your browser
- X is asked far less often and remembers posts it already loaded, to stay under its rate limit. Posts from all accounts appear in one list
- "VTuber news" is now "News". Click a headline to read the article with its pictures right here
- Links, X posts, videos and shared pictures open inside VoidSync. Sites that can't be shown here open in a small window
- What's new in VoidSync now appears once after an update, and any time from your profile
- For servers whose users can't install the companion, such as on phones: `SERVER_FEEDS=1` brings back loading through the server

## 1.4.0

- Picking a chat puts the cursor in the message box
- Share images and videos in chats: drop them in, paste them, or use the paper clip. Artwork can be dragged from a Danbooru or Pixiv block straight into a chat
- GIF picker with KLIPY search and favourites. Needs a free `KLIPY_API_KEY`
- Upload your own profile picture
- Link Discord to show your banner and find "Friends you might know". Needs `DISCORD_CLIENT_ID` and `DISCORD_CLIENT_SECRET`
- New names, pictures and banners reach your friends at once
- The button for adding a friend is no longer cut off in wide chat blocks

## 1.3.0

- VoidSync now carries the VoidLink logo: in the browser tab, next to the name and on the sign-in screen

## 1.2.0

- The scroll wheel now zooms the canvas around the cursor, smoothly and without Ctrl. Over a feed or chat it still scrolls that list. Shift and scroll moves the canvas sideways

## 1.1.1

- Dragging with the mouse no longer selects text. Messages, posts and text fields can still be selected and copied

## 1.1.0

- Danbooru images that a browser isn't allowed to load directly now come through your VoidSync server
- New switch in the Danbooru block: include explicit posts, after confirming you're 18 or older. Posts tagged as showing minors stay hidden
- Hidden tags now also work on posts with very long tag lists
- An image that can't be loaded says so instead of leaving a blank tile

## 1.0.0

The first release of VoidSync: Danbooru, Pixiv, X, VTubers and your friends, live on one dotted canvas.

- Ten blocks you can drag, resize, recolour and combine freely
- Follow Danbooru tags and artists, Pixiv artists, X accounts and YouTube channels
- Private and group chats with a friends list, presence and typing
- Layout, follows, collection, chat and feeds update live in every open tab
- Accounts with cookie sessions, dark and light mode, phone layout

**Start:** `npm install && npm run build && npm start` (Node.js 22.18+), then open http://localhost:3000. `npm run demo` uses sample data.

**Known limits**
- The connections to the real sites were tested against hand-written sample answers, not yet against the live sites. Please open an issue if a source fails.
- X shows its own embedded timelines unless the server has an API token or RSS bridge.
- Live and upcoming streams need a free Holodex key. Without one, recent uploads are shown.
- The Docker setup hasn't been run yet.
- There is no password reset.
