# Release notes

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
