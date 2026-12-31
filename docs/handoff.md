# Handoff

State on December 31, 2026, after 1.98.0. Written when a long session was closed. CLAUDE.md has the rules, `docs/map/` the files; this is only what stands in neither. Delete it once it's out of date.

## Just finished

- **1.98.0, the update popup and What's new** in a new look. The number is drawn strip by strip in `web/src/lib/ribbon.ts`. Not tried: Firefox, a real phone.
- **1.97.0, Pinterest block.** Type a name or paste a link, tick boards, done. Checked against the real Pinterest: a `pin.it` link shared from the app, the wall, originals, saving as a file. Not tried: Firefox, a real phone, dragging a pin into another program.
  - Pinterest's widget addresses are open to every web page but undocumented. They give the latest 50 pins per board or profile, no search, and no list of someone's boards: the ones offered are those its latest pins are on.
  - Its pictures show everywhere, but a page only gets one as a file through `/api/relay` (`onlyRelayed` in `web/src/lib/relay.ts`). With `RELAY=0`, saving and copying pins doesn't work. No companion change was needed.
- **1.96.3, X sign-in** ("X block isn't taking my login" in Rift). Found and fixed by the session "Discord VoidSync", after a handover from here. The owner hasn't confirmed yet that it works for them.
- **1.94.5 to 1.94.9:** Forge fixes (the owner: "all works"), pictures can be dragged out of the browser as files, slow pictures fixed, the Anime Watchlist is personal again, friends' pictures on it centred.

## Open, waiting for the owner

- **Cosplay block.** Offered: a wall of pictures read from X (Bluesky as a second source), hashtags safe for work only, explicit pictures only from accounts an admin approved, whose owners say they're 18 or older and post their own work. The owner hasn't answered. An open search for explicit pictures of real people was turned down by the session, not by the owner.
- **The News block is gone**, at the owner’s wish. The companion can still read Google News and Reddit’s old feed address: take both out of `extension/background.js` and `manifest.json` the next time it changes anyway. Reading articles that people link stays, and uses `behindGoogle` for Google News links.

## Ideas nobody asked to build

- MyAnimeList syncing by itself. Today it's an import someone starts.
- Forge behind `--api-auth` or `--gradio-auth`.

## What the owner has said

- Work on your own up to the release on GitHub. Normal releases go straight to `main`.
- "Only answer" or a plain question: change nothing.
- Everything live, never a refresh button. Speed comes first. Avoid companion and `.env` updates.
- Patch notes and the popup: short and simple. No mention of the Stable Diffusion block, admin features stay discreet.
- Electron work stays on `desktop` and doesn't go into `main`. No Android app yet.
- Keep site isolation and graphics acceleration on. Never unload anything that plays sound.
- No privacy policy for now. No anime streaming in the app.
- No own collection or galleries through the server on phones.
- 1.33.0 and 1.34.0 were rolled back on purpose. Those tags exist, so never use the numbers again.
- **Lists of suggestions:** nothing that's built or was proposed before; numbered, with headings; each a one-sentence summary and one sentence on how; think of how often a normal person would use it; mark favourites ★, 🟢 daily, 🟡 weekly, ⚪ now and then, 🧩 companion, 🖥 Windows app, 🌐 other service; end with "Where I'd start".

## Branches

- `main`: the website, server and companion.
- `desktop`: the Windows program.
- `shared`: VoidSync Rift, worked on by the session "Discord VoidSync".
- The others: look before using or deleting one.

## Working here

- `npm run release` takes everything changed in the folder and does the commit itself. A reminder about uncommitted changes while it runs can wait; editing files meanwhile can't. It refuses when `main` has newer commits: `git stash -u && git pull --ff-only && git stash pop`, then again.
- An edition needs at least three tags.
- Tests against real sites: the server needs `NODE_USE_ENV_PROXY=1` in the cloud container. The environment allows the hosts used so far, Pinterest's five included.
- Real drags between programs can be tested under Xvfb with openbox and xdotool. Playwright's own drags don't leave the page.
