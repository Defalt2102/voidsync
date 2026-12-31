<img src="web/public/logo.svg" width="96" alt="">

# VoidSync

Danbooru, Gelbooru, Pixiv, Pinterest, X, VTubers and your friends, live on one endless canvas.

![VoidSync in dark mode](docs/dark.jpg)

<sub>Screenshots show the built-in demo data.</sub>

## Start

You need [Node.js](https://nodejs.org) 22.18 or newer.

```sh
npm install
npm run build
npm start        # http://localhost:3000
```

`npm run demo` starts it with generated sample data instead of real sources. `docker compose up -d` runs it in a container.

## What it does

- **A blank, dotted canvas** to fill with blocks. Double-click where you want a block, or drag one out of the menu. Move blocks by their header, resize them at the edges, pan and zoom anywhere. Scroll to zoom, drag the background to move around. *Tidy up* packs everything neatly.
- **The void.** Blocks come out of the black hole at the bottom. Drop one back in to remove it.
- **Over thirty blocks:** Danbooru, Gelbooru, Pixiv, Pinterest, X / Twitter, Twitch and YouTube, news, watchroom, radio, chat, friend activity, collection, gallery, frame, random pick, slideshow, moodboard palette, drawing board, guess the character, tier list, anime watchlist, birthdays, checklist, calendar, finance planner, countdown, note, note delivery, Steam, free games, gacha dailies and suggestions. Admins also get a Discord bot connection, which posts a folder of their collection to a channel. Add any of them more than once, each with its own settings, name and colour.
- **Or Application mode:** groups, blocks and messages in a sidebar, one of them open, like the chat apps you know. The icon at the bottom right switches, at any time. Each group has its own shared blocks beside its chat. Hold one block on another for three seconds to group them.
- **Profiles** with a banner and widgets: favourite artworks, shows, games, songs.
- **Groups:** mats that carry several blocks at once. Focus on one, and its blocks fill the screen.
- **Follow** Danbooru and Gelbooru tags and artists, Pixiv artists, X accounts and YouTube channels.
- **Chat** with friends in private or group chats, with replies, emoji reactions, deleting, who’s online, typing and unread counts. Share images, videos, artwork and GIFs, upload a profile picture, and link Discord to show your banner and find people you know. Explicit pictures are blurred until you choose to see them. Pin a chat to the screen to keep writing while a video is in fullscreen, and drag posts from X into a chat.
- **Notes** with headings, lists, checkboxes, links and pictures. On shared boards, several people write at once.
- **Tier lists** to play with the artworks you saved, alone or with friends.
- **Suggestions** from the people using your server land in `suggestions.jsonl` in its data folder.
- **Checklists** to share. Send one to a chat or give friends its code, and everyone ticks things off together.
- **Shared boards** that friends arrange together live, and **templates** to start from or pass on with a code.
- **Galleries** for any picture: drop files, artworks, pictures from chats or other websites, and arrange them. They’re only yours on your own boards, and everyone’s on a shared one. Keep them in rows, or place, resize and turn them freely.
- **Radio:** pick a genre and it plays, or search a song by name. Everyone listening hears the same, on every board, without an account anywhere. Links from YouTube, SoundCloud and Spotify, whole playlists, your own files and the sound of a browser tab work too. A shared board has its own radio.
- **Drawing boards, radios, countdowns and a guessing game** to share the same way. The game's characters come from AniList.
- **Friend activity** shows what friends saved, watched or finished. Nobody shares anything until they turn it on. Sort friends into **circles** to choose who sees it.
- **Find a picture's source** through SauceNAO, IQDB and trace.moe.
- **Watchrooms** to watch videos together, shared the same way, or on your own. Playing, pausing and jumping happen for everyone. YouTube, Vimeo, Twitch videos and video files stay in step.
- **As an app** on Android and Windows, with its own icon and window: open *VoidSync as an app* in your profile. Pictures and links from other Android apps can be shared straight into it.
- **Notifications** for messages, pings, friend requests and reminders, even while VoidSync is closed, and a **bell** that keeps what you missed.
- **Send to VoidSync:** right-click a picture, link or page on any site and pick one of your last four chats, or somewhere else: another chat, a folder or a board. Takes the companion.
- **Everything is live.** New posts, messages and layout changes reach every open tab and device by themselves.
- Accounts with cookie sessions, dark and light mode, keyboard control, and a layout for phones: one block at a time, swipe to the next.

![VoidSync in light mode](docs/light.jpg)

## Sources

Feeds load from each person's own browser and connection. The server doesn't contact these sites, with one exception below. Most of them don't let web pages read them, so VoidSync comes with a **companion**, a small extension for Chrome, Edge, Brave, Opera and Firefox (128 or newer).

A guide opens by itself when a computer doesn't have it yet, and any time from the profile:

1. Download `voidsync-companion.zip`. Your browser packs it with your VoidSync address inside, so it connects there by itself.
2. Open `chrome://extensions` and turn on *Developer mode*.
3. Drag the zip onto that page. No unpacking needed. If dragging doesn't work, unpack it and choose *Load unpacked*.

**In Firefox,** the guide has an *Add to Firefox* button. It installs `signed/companion-<version>.xpi`, which Mozilla signed, because normal Firefox only keeps signed extensions.

A new companion version has to be signed again, with the same Mozilla account. Without a signed file, the guide falls back to loading it through `about:debugging`, which Firefox forgets when it closes. Two ways to sign:

- **By hand:** run `node scripts/companion.ts --firefox <folder>`, zip the folder's contents, upload that on [addons.mozilla.org](https://addons.mozilla.org/developers/) as *On your own*, and save the signed file as `signed/companion-<version>.xpi`.
- **By itself:** create API credentials on [addons.mozilla.org](https://addons.mozilla.org/developers/addon/api/key/) and save them on GitHub under *Settings, Secrets and variables, Actions* as `AMO_ISSUER` and `AMO_SECRET`. The release workflow then signs new versions.

Updates work the same way and replace the old version. To connect the companion to another VoidSync, open that page and click the companion's icon. Clicking it again disconnects. Browsers don't allow websites to install extensions by themselves; only a listing in the Chrome Web Store would make it a single click.

It also shows the reminders you set for streams and countdowns, even while VoidSync is closed.

The companion only answers pages you connect this way. With your sign-ins it reads a short, fixed list of addresses ([background.js](extension/background.js)); articles are read without any sign-in. From other sites it only reads what you right-click and send to VoidSync. For sending, it holds a key that can put something into your chats and nothing else: it can’t read messages, and it never has your password. Your profile lists these browsers under Settings, Connections, where you can disconnect them. Connect only VoidSync servers you trust.

| Source | Without an account | With your account |
| --- | --- | --- |
| Danbooru | Works | Name and API key: higher limits |
| Gelbooru | Works, with companion 1.8 or newer | |
| Pinterest | Works, public boards, no companion needed | |
| Pixiv | Rankings, tags, artists | Sign in on pixiv.net in the same browser |
| X / Twitter | X's embedded timelines, one account at a time, often limited | Sign in on x.com: the real X, with your timeline, accounts and hashtags |
| Streams | YouTube, Twitch and Kick channels: live streams and new videos | Holodex key (free): every VTuber who's live |
| News | Google News, which also has the posts of many subreddits | |

**How X works:** blocks show X's own pages. X doesn't allow that by default, so the companion lifts the block for connected VoidSync pages, and copies your X cookies into a compartment of the same browser that only counts for X inside VoidSync. The page and the server never see them, and signing out on x.com clears them. When X renews its security token inside a block, the companion keeps the new one in your browser, as X's own page would. X may object to being shown inside other apps, so use it at your own risk.

Keys are added in the profile and stay in that browser. These sites don't push updates to others, so each open page checks its feeds every 30 seconds to 3 minutes while it's visible.

Gelbooru, Pixiv, YouTube uploads and X use public but undocumented or limited interfaces, which can change. Sensitive posts are off by default. Danbooru and Gelbooru blocks can also show explicit posts after an age confirmation; Pixiv blocks never show R-18 works.

**Blocked countries:** where a country or provider blocks Danbooru or Pixiv, the companion can't reach them. VoidSync notices that and loads them through your server for 12 hours, then tries directly again. Only public posts and pictures go this way, never anyone's keys or sign-ins. It helps only if your server stands where the site isn't blocked. Some blocks have legal reasons, such as age checks, and as the server's owner you answer for what it passes on. Radio stations go the same way for people who can't reach them, as long as the public directory of stations lists them. Set `RELAY=0` to turn all of it off.

**Phones and other browsers** can't use the companion. If your users need them, set `SERVER_FEEDS=1`: the server then loads the feeds for everyone, from its own address and with the keys in `.env`.

## GIFs and Discord

Both are optional and set up once per server, in `.env`.

- **GIF search:** get a free key at [partner.klipy.com](https://partner.klipy.com) and set `KLIPY_API_KEY`. Browsers call KLIPY directly, as its terms require, so people signed in to your server can see the key.
- **Discord:** create an application at [discord.com/developers/applications](https://discord.com/developers/applications). Under *OAuth2*, add the redirect `http://localhost:3000/api/discord/callback` (or your own address with the same ending), then set `DISCORD_CLIENT_ID` and `DISCORD_CLIENT_SECRET`. VoidSync asks for the Discord name, picture and banner, and for the friends list only if you turn that on, see below. People are told what’s read, kept and shown to others before they link, and in their profile under *Connections*.
- **Spotify:** needs no setting in `.env`. An admin (`npm run admin`) finds the steps in the admin panel. It takes an app from [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard), whose owner needs Premium, and an address of VoidSync with https. Spotify allows its owner and five others to link their accounts, for private use.
- **MyAnimeList import:** needs no setting in `.env`. An admin finds the steps in the admin panel. It takes a free app from [myanimelist.net/apiconfig](https://myanimelist.net/apiconfig).
- **Song search in the radio:** works through the companion. For people without it, an admin can save a free YouTube key in the admin panel, with no setting in `.env`.
- **Friends from Discord as suggestions:** Discord only lets apps read friends lists after you ask for access to its Social SDK, in the form under *Social SDK* of your application. Once you have it, turn on *Discord friends* in VoidSync’s admin panel. Until then, nobody is suggested and no friends list is read. VoidSync only keeps which friends are both here, and deletes that when someone unlinks or you turn it off.
- **Emotes from your Discord server:** everyone on your VoidSync can use them in messages and reactions. You choose the server by inviting a bot to it:
  1. Open your application at [discord.com/developers/applications](https://discord.com/developers/applications), or create one. Under *Bot*, press *Reset Token* and copy the token.
  2. Set `DISCORD_BOT_TOKEN` in `.env` and restart VoidSync. Treat the token like a password.
  3. The server log now shows an invite link. Open it and pick your server. You need the "Manage Server" permission there.
- **"Send to VoidSync" in Discord:** uses the same bot and sets itself up when the server starts. People with a linked Discord account add it under *Settings*, *Connections*. Turn on *Public Bot* on the *Bot* page of your application, or only you can add it, and leave *Interactions Endpoint URL* empty.
- **/watch in Discord:** comes with the same bot and is there on its own. It opens the channel's watchroom, with a link on if you add one, and posts a card with what's on, who's there and a button to join. On servers the bot is on, the card stays up to date. Elsewhere it does for a quarter of an hour. For its links VoidSync takes the address you entered as a redirect for linking accounts, or `PUBLIC_URL`.
- **Groups linked with a Discord channel:** an admin opens the group, clicks its member count and picks *Link to Discord*. If the bot isn't allowed to yet, the button beside it invites it again with the permissions it needs. The bot turns on its *Message Content Intent* by itself, which lets it read messages, and only uses it while a group is linked. The channel gets a message that says it's linked. Bots, reactions and older messages aren't carried over.

  The bot needs no permissions and gets no messages. Invite it to more servers to add theirs. New, renamed and removed emotes show up at once.

## Hosting

VoidSync needs a server that keeps running; static hosting such as GitHub Pages can't run it. Put it behind HTTPS and set `TRUST_PROXY=1` when a reverse proxy sits in front, so session cookies are marked secure. Your proxy must allow WebSockets on `/ws`. The database and uploaded files are in `DATA_DIR`; back up that folder. Uploads are limited to `MAX_UPLOAD_MB` (50) each and 2 GB per person; bigger files are sent in pieces under 1 MB, so the usual limits of a reverse proxy don't matter.

Installing VoidSync as an app and notifications while it's closed only work over HTTPS; browsers insist on that. There's nothing to set up: the server makes its own key for notifications and sends them, encrypted, through the services of the browsers' makers (Google, Mozilla, Microsoft, Apple), so it has to be allowed to reach the internet.

`npm run admin -- NAME` on the server makes an account an admin (in Docker: `docker compose exec voidsync node server/link-admin.ts NAME`). Admins can reset passwords, lock accounts, close VoidSync for maintenance, and ask everyone who still has an old page open to reload after an update. Add `--remove` to take it back.

## Develop

`npm run dev` serves the app with hot reload at http://localhost:5173. `npm run check` runs every test, the ones in a real browser too (they need [Playwright](https://playwright.dev): `npm install -g playwright && playwright install chromium`), and `npm run release` publishes a new version, see [docs/releasing.md](docs/releasing.md). [docs/map](docs/map) maps every feature to its files.
