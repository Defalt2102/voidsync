# Releasing

The version in `package.json` decides: `.github/workflows/release.yml` runs the checks on every push to `main`, and tags and publishes when the version is new.

    npm run release -- patch "1.92.1: what it is"           # checks, version, commit, push, waits for the workflow
    npm run release -- minor "…" --edition "Media, Steam"   # also turns `Next` into an edition with these tags
    npm run release -- none "…"                             # commits and pushes without a new version
    … --dry                                                 # says what it would do, changes nothing

It takes everything that's changed in the folder, so look at `git status` first. More texts after the first become more paragraphs of the commit message. If a check fails, the version and the changelog are put back and nothing is committed.


**Patch notes come in editions, like Discord's, not one per release.** `CHANGELOG.md` is what users see in the app.

- A small release (a fix, a tweak, one more setting) gets no section and no popup. Write its line under `## Next` at the top, mostly under `### Bugfixes`. The app doesn't show `Next`; the release on GitHub does.
- Once there's something worth a popup, such as a new block or a handful of lines, turn `Next` into `## <version> (<Month day, year>)`. That version has to be the one being released. Right under it goes `<!-- tags: Media buttons, Steam, … -->`: one to three words each (20 characters at most), the most interesting first, as the popup for updates shows five.
- Topics are `###` headings by area: New blocks, Chat, Canvas, Radio, Everything else. Never one per feature. Three to six for an edition.
- One line per change, starting with its bold gist. No points below points, no lists of details. 
- Fixes and small changes, which don't interest most people, go under `### Bugfixes`, always the last topic: plain short lines without bold. It's shown small and folded. When in doubt whether something is worth a topic, it belongs there.
- Leave something out only when the owner wants it kept out of the notes. Only `**bold**` and code marks work.
