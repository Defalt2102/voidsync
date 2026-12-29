# Every other block

**New block:** first see whether it fits into one that's there, as a page or another way to place it (`or` in `meta.ts`). Otherwise add the type to `shared/types.ts` and `server/board.ts`, an entry in `blocks/meta.ts` (also on one of its `shelves`) and `blocks/registry.ts`, and one file in `blocks/`.

| To change | Read |
| --- | --- |
| One block | `web/src/blocks/<type>.tsx` (exports `View`, `Settings`) and its `.css`. Chat's parts are in `blocks/chat/`. |
| Block names, sizes, defaults | `web/src/blocks/meta.ts` |
| Drawing board (server / client) | `server/drawings.ts` / `web/src/blocks/draw.tsx`, `web/src/lib/ink.ts` (strokes on a canvas) |
| Guess the character (server / client) | `server/games.ts`, `shared/guess.ts` (is it the right name) / `web/src/blocks/guess.tsx`, `web/src/lib/anilist.ts` (characters, how niche) |
| How it's played: turns, teams (server / client) | `pass`, `/rules`, `/team`, `/skip` in `server/games.ts` / `web/src/blocks/guess/Rules.tsx` |
| Its looks: words and questions answered by themselves / counting Danbooru's tags / filter / answers beside the block, on phones as tabs | `shared/looks.ts` / `sources/looks.ts` / `web/src/lib/looks.ts` / `web/src/blocks/guess/Overview.tsx` |
| Countdowns (server / client) | `server/countdowns.ts` / `web/src/blocks/countdown.tsx`, `web/src/lib/countdown.ts` |
| Client state of drawing boards, countdowns, games | `web/src/state/joints.ts` |
| Notes: text and Markdown, editing as arithmetic / the page people write on / sending and merging on shared boards / the block, its pictures (a gallery of its own) | `web/src/lib/note.ts` (tested in `test/note.test.ts`) / `web/src/blocks/note/Editor.ts` / `blocks/note/sync.ts`, `shared/merge.ts`, `/notes` in `server/desks.ts` / `web/src/blocks/note.tsx` (root class `.notepad`) |
| Tier lists (server / client) | `server/tiers.ts` / `web/src/state/tiers.ts`, `web/src/blocks/tiers.tsx` |
| Slideshow, in step on shared boards (`run`, `show`, `by` in its config) | `web/src/blocks/slides.tsx`, `web/src/lib/clock.ts` (the server's clock) |
| Stable Diffusion (`diffusion`), for admins, shared on boards: talking to Forge, the queue, who may what (tested in `test/forge.test.ts`, `test/browser/diffusion.mjs` with `test/fakeforge.mjs`) / what's refused or explicit / state / the block, its pickers / its Image edit tab, painting / finishing tags and chants / LoRAs in a prompt, sizes / Forge's presets, tag completion's files, the forge-image-edit extension | `server/forge.ts` / `shared/forge.ts` / `web/src/state/forge.ts` / `web/src/blocks/diffusion.tsx`, `diffusion/Shelf.tsx` / `diffusion/Edit.tsx`, `Paint.tsx` / `diffusion/Prompt.tsx` / `web/src/lib/prompt.ts` / `server/forge/presets.ts`, `words.ts`, `edit.ts` |
| Moodboard palette: the block, Windows theme / finding colours | `web/src/blocks/palette.tsx` (root class `.shades`) / `web/src/lib/colour.ts` |
| Character sheets: each field is a config key of its own (the ones everyone has: `FIXED`; own ones: `own:<id>`), pictures lie in a gallery like a note's | `web/src/blocks/character.tsx` |
| Watchlist (server / client) / adding shows / shows watched together on a shared board (`shows` in its config, progress stays each person's own) / turning old release trackers into it | `server/watchlist.ts` / `web/src/state/watchlist.ts`, `web/src/blocks/watchlist.tsx` / `watchlist/Add.tsx` / `watchlist.tsx` / `server/onelist.ts` |
| Importing from MyAnimeList: signing in and reading the list / the small window's end / matching and putting it on the watchlist (tested in `test/mal.test.ts`, `test/browser/mal.mjs`) / button / the owner's app | `server/mal.ts` / `web/public/mal.html`, `mal.js` / `web/src/state/mal.ts`, `web/src/lib/mal.ts` / `web/src/blocks/watchlist/Mal.tsx` / `MalApp` in `web/src/components/Admin.tsx` |
| The watchlist's “Season” page | `web/src/blocks/watchlist/Season.tsx`, `web/src/lib/releases.ts` |
| Note Delivery (`delivery`): notes written with a key (server / client, the key, dragging away) / the dark screen with the black hole, free of React and imports as the Windows program copies it / which keys someone may pick / the block | `server/captures.ts` / `web/src/state/captures.ts` / `web/src/lib/capture/scene.ts`, `scene.css` / `web/src/lib/capture/keys.ts` / `web/src/blocks/delivery.tsx` |
| Finance Planner (`finance`): arithmetic (tested in `test/money.test.ts`) / entries (server / client) / pages / the form and small pieces / reminders for bills | `web/src/lib/money.ts` / `server/finance.ts` / `web/src/state/finance.ts` / `web/src/blocks/finance.tsx` / `blocks/finance/parts.tsx` / `web/src/lib/reminders.ts` |
| Gacha dailies (`gacha`): the games, resets (tested in `test/gacha.test.ts`; `unsure` marks times nobody could confirm) / the block. Everything about someone lies in `mine` in its config | `web/src/lib/gacha.ts` / `web/src/blocks/gacha.tsx` |
| Steam (`steam`), Free games (`free`): reading Epic and Steam for everyone, without keys (tested in `test/outside.test.ts`) / GamerPower and Hoyoverse's events, straight from the browser / loading once for all blocks | `server/outside.ts`, `web/src/blocks/steam.tsx`, `free.tsx` / `web/src/lib/games.ts` / `web/src/lib/polled.ts` |
| Calendar (`cal`), for Google, Apple and Outlook: how to find an address / everything it shows and does / reading calendar files (tested in `test/ical.test.ts`) / loading / which addresses count / fetching | `web/src/blocks/cal.tsx` / `blocks/cal/Cal.tsx` / `web/src/lib/ical.ts` / `web/src/lib/calendars.ts` / `shared/calendars.ts` / `server/ical.ts` |
| Blocks that became part of others or left (1.85), on boards, in templates and from old pages (tested in `test/today.test.ts`) | `shared/today.ts`, `asToday` in `server/onelist.ts`, `blocks` in `server/board.ts` |
| Checklists (server / client) | `server/lists.ts` / `web/src/state/lists.ts`, `web/src/blocks/checklist.tsx` |
