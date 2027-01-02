# Canvas, boards, groups, arrows

**New thing an arrow does:** an entry in `shared/wires.ts` puts it into the settings, the help, its search and the highlights. Then make it happen: in `server/wires.ts` with `find('<id>', people)`, or in `web/src/state/wires.ts` with `onward(block, '<id>')`. Arrows that exist already never start by themselves.

| To change | Read |
| --- | --- |
| Right-click menu | `web/src/lib/menu.ts` (`offer` actions from `onContextMenu`), `web/src/components/ContextMenu.tsx` |
| Dragging, resizing, spawn and void animations | `web/src/components/BlockFrame.tsx` |
| Lines while dragging and what blocks click to / locked blocks (`lock` in a block's config: check it before moving or removing anything) | `web/src/lib/guides.ts` (tested in `test/guides.test.ts`), `neighbours` in `BlockFrame.tsx` / `lockItem`, `heldBack` in `BlockFrame.tsx`, `Mat.tsx`, `tidy` in `board.ts` |
| Arrows between blocks: what they are, where they go (arithmetic) / drawing, undo / lines, conveyor belts, dots, settings | `web/src/lib/arrows.ts` (kept in the config of the block they start at, as `arrow:<id>`, with their sides `out` and `in`) / `web/src/state/arrows.ts` / `web/src/components/Arrows.tsx` |
| What arrows do (`does` in an arrow, `chat` if it's about one): the list everything reads, also the help / on the server, also while nobody's here / in the browser of whoever clicks / the help with its connecting | `shared/wires.ts` / `server/wires.ts` (hears of things through `hub.sent`, `played`, `planned`, `live`; tested in `test/wires.test.ts`) / `web/src/state/wires.ts` / `web/src/components/Connections.tsx`, `Does` in `Arrows.tsx` |
| Decoration that holds still while nobody looks (`data-rest`, `useRest`): add endless animations there. Backgrounds (`data-rest-back`) and the black hole (`data-rest-hole`) have a say of their own, for Rift, tested in `test/browser/rest.mjs` | `web/src/lib/rest.ts`, `web/src/styles/void.css` |
| Decoration that moves about 30 times a second at most (the black hole, backgrounds, drawn frames, small picture decorations, names): the class `slow` with `useSeen`, `--each` for even less | `web/src/lib/slow.ts`, `web/src/lib/flair.ts` |
| Pictures riding on conveyor belts | `web/src/lib/freight.ts` (takes whatever pictures a block shows; mark explicit ones with `data-explicit`) |
| Groups put away for later: they lie on a board that isn't one (`AWAY`) and come back from the block menu | `putAway`, `takeBack`, `awayGroups` in `web/src/state/board.ts`, `Mat.tsx`, `VoidDock.tsx` |
| Compass at the top of the canvas / whether it's on | `web/src/components/Compass.tsx` / `web/src/state/compass.ts` |
| Groups: joining, moving, focus | `web/src/state/groups.ts`, `web/src/components/Mat.tsx`, `web/src/lib/mats.ts` (arithmetic) |
| Camera, tidy, board sync | `web/src/state/board.ts` |
| Several boards: switching, moving blocks (`blocks` is only the one shown, `everything()` is all) | `web/src/state/board.ts`, `web/src/components/Boards.tsx`, `server/board.ts` |
| Shared boards: blocks, rights, pointers (server) / keeping in step / tab and panel / pointers | `server/desks.ts` / `web/src/state/desks.ts`, `takeIn` and `flush` in `board.ts` / `web/src/components/Shared.tsx` / `web/src/lib/cursors.ts`, `web/src/components/Cursors.tsx` |
| Others' changes on a shared board played as animations (`by` in `desk-blocks` says whose) | `web/src/lib/motions.ts` |
| Which settings stay each person's own on a shared board or out of a template (add new personal ones here) | `shared/own.ts` |
| Board templates (server / client) | `server/templates.ts` / `web/src/state/templates.ts`, `web/src/components/Templates.tsx`; the ready ones: `web/src/lib/ready.ts` (a new block goes into one) |
| Phones: pages, search and names at the top (they make way while scrolling: `web/src/lib/reading.ts`), bottom bar, chat, what a phone has in its profile (`Extra`) (`PHONE` in `web/src/lib/phone.ts` and the same query in the CSS) | `web/src/components/Phone.tsx`, `web/src/styles/phone.css` |
| Undo and redo | `web/src/state/history.ts` |
| Quick search (Ctrl+K) | `web/src/components/QuickSearch.tsx` |
| Block menu, dragging out of it / which block stands on which shelf | `web/src/components/VoidDock.tsx`, `void-menu.css` / `shelves` in `web/src/blocks/meta.ts` |
| Background of the canvas (dots, grid, stars), ripples. Only what the pointer pulls at is drawn one by one, the rest is a repeating tile | `web/src/lib/dots.ts` |
| Marks on `<html>` (`data-app`, `data-side`, `data-tuner`, `data-corner`, `data-carrying`): use them instead of a page-wide `:has()`, which restyles everything on each change | `web/src/lib/mark.ts` |
| Sign-in screen and its sky | `web/src/components/AuthScreen.tsx`, `web/src/lib/starfield.ts` |
| Scroll wheel zoom | `web/src/lib/wheelZoom.ts` |
| Pan, pinch, empty state | `web/src/components/Canvas.tsx` |
| Colours, buttons, inputs | `web/src/styles/base.css` |
| One block in its own window (`/?widget=<id>`), which stays on top in the Windows program: which are out, opening / the page of such a window / the empty place on the board | `web/src/lib/widget.ts` / `web/src/components/Widget.tsx` / `out` in `BlockFrame.tsx` |
| Which blocks someone may add here | `offered` in `web/src/state/board.ts` |
