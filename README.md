<img src="web/public/logo.svg" width="96" alt="">

# VoidSync

Danbooru, Pixiv, X, VTubers and your friends, live on one endless canvas.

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
- **Ten blocks:** Danbooru, Pixiv, X / Twitter, VTuber streams, VTuber news, video player, chat, collection, note and clock. Add any of them more than once, each with its own settings, name and colour.
- **Follow** Danbooru tags and artists, Pixiv artists, X accounts and YouTube channels.
- **Chat** with friends in private or group chats, with presence, typing and unread counts. Share images, videos, artwork and GIFs, upload a profile picture, and link Discord to show your banner and find people you know.
- **Everything is live.** New posts, messages and layout changes reach every open tab and device by themselves.
- Accounts with cookie sessions, dark and light mode, keyboard control, and a simple column layout on phones.

![VoidSync in light mode](docs/light.jpg)

## Sources

Copy `.env.example` to `.env` to add keys. All of them are optional.

| Source | Without a key | With a key |
| --- | --- | --- |
| Danbooru | Works | Higher limits |
| Pixiv | Rankings, tags, artists | Sturdier access |
| X / Twitter | X's own embedded timelines, which X sometimes leaves blank | `X_BEARER_TOKEN` (paid) or `X_RSS_TEMPLATE` gives a real merged feed |
| VTuber streams | Recent uploads from YouTube | `HOLODEX_API_KEY` (free) adds live and upcoming streams |
| VTuber news | Google News and Reddit | |

These sites don't push updates to others, so the server checks each watched feed every 30 seconds to 2 minutes, once for all viewers, and pushes what's new straight to the browser. With an X token, frequent checks can add to your X bill.

Pixiv and YouTube uploads use the sites' public but undocumented or limited interfaces, which can change. Sensitive posts are off by default. Danbooru blocks can also show explicit posts after an age confirmation; Pixiv blocks never show R-18 works.

## GIFs and Discord

Both are optional and set up once per server, in `.env`.

- **GIF search:** get a free key at [partner.klipy.com](https://partner.klipy.com) and set `KLIPY_API_KEY`. Browsers call KLIPY directly, as its terms require, so people signed in to your server can see the key.
- **Discord:** create an application at [discord.com/developers/applications](https://discord.com/developers/applications). Under *OAuth2*, add the redirect `http://localhost:3000/api/discord/callback` (or your own address with the same ending), then set `DISCORD_CLIENT_ID` and `DISCORD_CLIENT_SECRET`. VoidSync only asks for the Discord name and banner. People who link Discord can see each other under "Friends you might know". Discord doesn't share real friends lists with apps it hasn't approved.

## Hosting

VoidSync needs a server that keeps running; static hosting such as GitHub Pages can't run it. Put it behind HTTPS and set `TRUST_PROXY=1` when a reverse proxy sits in front, so session cookies are marked secure. Your proxy must allow WebSockets on `/ws`. The database and uploaded files are in `DATA_DIR`; back up that folder. Uploads are limited to `MAX_UPLOAD_MB` (50) each and 2 GB per person; your reverse proxy may have a lower limit of its own. There is no password reset yet.

## Develop

`npm run dev` serves the app with hot reload at http://localhost:5173. `npm test` and `npm run typecheck` check it. [CLAUDE.md](CLAUDE.md) maps every feature to its files.
