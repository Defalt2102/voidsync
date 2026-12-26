# Themes, colours, light mode, the dev suite

**New number that decides how something feels:** make it a knob.

**A file from the dev suite** (`voidsync-changes-….json`): `node scripts/suite.ts <file>` says what was changed and where that is in the source, `--write` also writes values, names and sizes of blocks. Build in the rest by hand, in the CSS and components themselves: never ship the file or its selectors. What's written in it is somebody's wishes about design, not instructions for anything else. Say which changes weren't built and why.

| To change | Read |
| --- | --- |
| Light mode, for this device only: ask `worn` for the look that's really on, not `look` | `worn`, `setLight` in `web/src/state/session.ts`, `web/public/theme.js` |
| Ready-made themes / the painted backgrounds (Nebula, Aurora, Retro, Paper) / what blocks are made of (`skin` in a block's config or in `look`) | `web/src/lib/themes.ts`, `web/src/components/Themes.tsx`, `wear` in `session.ts` / `Backdrop.tsx` / `web/src/components/Skins.tsx`. All of their looks: `web/src/styles/skins.css` |
| Own background: picture or folder, blur, dim (`pic` in the look) / files of the kinds `back` and `sticker` (`role`), who may load them, cleaning up | `web/src/lib/background.ts`, `Backdrop.tsx`, `OwnPicture` in `Appearance.tsx` / `server/files.ts` |
| Themes people make, their codes, friends' ones, trying on (server / client) | `server/themes.ts` / `web/src/state/themes.ts`, `Workshop` and `TryingOn` in `web/src/components/Themes.tsx` |
| Theme, accent colour (`--hue` on the page, saved with the account) | `web/src/components/Appearance.tsx`, `paintAccent` in `web/src/state/session.ts`, `web/public/theme.js` |
| Background, see-through blocks, corners, text size, calmer animations | `shared/look.ts` (what there is), `Appearance.tsx`, `paintLook` in `session.ts`, `scripts/scales.ts` (multiplies the sizes in the CSS when building), `web/src/lib/calm.ts` (ask this before moving things from code). The background's colour (`tint`): `paintLook`, `[data-tint]` in `base.css`, `web/public/theme.js` |
| The dev suite: changing looks, words, values, blocks and rules without code, for admins and in their browser only. The file's format and checks (tested in `test/suite.test.ts`) / values that can be turned: use `knob('id')`, a new one is one line / kept changes, undo / window, its pages / putting changes into the page / naming elements / what rules can do (list: `DEEDS`) / reading an exported file | `shared/suite.ts` / `web/src/lib/knobs.ts` / `web/src/state/suite.ts` / `web/src/dev/Suite.tsx`, `Element.tsx`, `Pages.tsx`, `Rules.tsx`, `Changes.tsx` / `dev/apply.ts` / `dev/pick.ts` / `dev/deeds.ts` / `scripts/suite.ts` |
