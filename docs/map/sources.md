# Sources, feeds, posts, the viewer

**New source:** add the kind to `FeedKind`, a module in `sources/`, an entry in `sources/index.ts`, a sample in `server/demo.ts`, and its address in `extension/background.js` and `manifest.json`. Live updates then work by themselves.

| To change | Read |
| --- | --- |
| Finding a picture's source: the window (hands the file to SauceNAO or IQDB with a form) / anime scenes from trace.moe | `web/src/components/SourceFinder.tsx` / `web/src/lib/scenes.ts` |
| One artist's works, or one tag, in a Danbooru, Gelbooru or Pixiv block | `web/src/blocks/ByArtist.tsx`, `showArtist`, `showTag` in `web/src/state/board.ts` |
| Danbooru and Gelbooru blocks: what they share (the search in the header and chosen tags, Pixiv's too: `TagSearch.tsx`; any block can export a `Head`) / Gelbooru's own | `web/src/blocks/Booru.tsx` / `sources/gelbooru.ts` (reads public pages, its API wants a key), `web/src/lib/details.ts` (artist and full picture, looked up one at a time) |
| Pinterest: what it gives (the latest 50 pins of public boards, straight from the browser, no search) / which names and links count (tested in `test/pinterest.test.ts`) / short links from the app / the block, adding boards. Pins have no artist or tags: `hasTags` in `web/src/lib/star.ts` | `sources/pinterest.ts` / `shared/pinterest.ts` / `server/pinterest.ts` / `web/src/blocks/pinterest.tsx` |
| One source | `sources/<name>.ts` (runs in the browser, or on the server with `SERVER_FEEDS`) |
| Feed parameters, poll intervals | `sources/index.ts` |
| News: headlines, and subreddits through Google News (Reddit has no feeds any more) | `sources/news.ts`, `web/src/blocks/news.tsx`, tested in `test/browser/news.mjs` |
| How the browser loads feeds, images | `web/src/lib/feeds.ts`, `remoteImage.ts` |
| Going around geo-blocks (server / client) | `server/relay.ts` / `web/src/lib/relay.ts` |
| Pictures sent in chats, on phones and wherever there's no companion | `lent` in `web/src/lib/remoteImage.ts` (`sent` asks for it), tested in `test/browser/no-companion.mjs` |
| Videos from Danbooru and Gelbooru: ways to them / the player / why it needs a service worker | `web/src/lib/clips.ts`, `fetchVideo` in `server/image.ts` / `web/src/components/ArtVideo.tsx` / `web/public/sw.js` |
| Overlay for articles, posts, videos | `web/src/lib/inside.ts`, `web/src/components/Viewer.tsx`, `web/src/lib/article.ts` |
| The real X in a block | `web/src/blocks/twitter/Live.tsx`, `web/src/state/x.ts`, `extension/x-frame.js` (looks, links), `x-page.js` (new posts), `background.js` (sign-in), checked by `test/browser/x-sign-in.mjs` |
| Pixiv sign-in: noticing it, sensitive and R-18 works | `web/src/state/pixiv.ts`, `web/src/blocks/pixiv.tsx`, `sources/pixiv.ts` |
| A tag or show on another site, translated | `web/src/lib/tagnames.ts`, `tagwords.ts` (text only, tested) |
| When episodes air, from AniList / the watchlist's order by that | `web/src/lib/releases.ts` / `web/src/lib/airing.ts` |
| Random pick | `web/src/blocks/pick.tsx`, `random` in `sources/danbooru.ts` |
| Twitch and YouTube (`streams`): live and new / its “Planned” page | `web/src/blocks/streams.tsx` / `blocks/streams/Plan.tsx`, `week` in `sources/streams.ts` |
| Which links the streams block takes / live checks | `web/src/lib/channels.ts` / `sources/streams.ts` |
