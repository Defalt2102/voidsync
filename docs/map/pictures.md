# Pictures, files, the collection, galleries

| To change | Read |
| --- | --- |
| Pictures in blocks: which size, letting go of what's far away (`useThumb`: give its `ref` to an `img` that keeps its size) / how long feeds stay | `web/src/lib/thumb.ts`, `fit.ts` / `web/src/lib/fewer.ts` (both tested in `test/thumbs.test.ts`) |
| Small copies of uploaded pictures (needs the optional package `sharp`) / which size the browser asks for | `server/previews.ts` / `web/src/lib/fit.ts` |
| Zooming into an opened picture | `web/src/lib/closer.ts`, tested in `test/browser/closer.mjs` |
| Opened or downloaded artworks in full size | `originals` in `web/src/lib/fit.ts` (the address), `web/src/lib/whole.ts` (loading) |
| What a download is called: kept with the upload (`naming`), sent along by the server (`give`), read when saving (`savePicture`; artworks go by their site's names: `saveArt`, `slugOf` in `sources/danbooru.ts`); tested in `test/browser/names.mjs` | `web/src/lib/upload.ts` / `server/files.ts` / `web/src/lib/save.ts`, `called` in `shared/media.ts` |
| Which files can be shared, told by their content; cleaning JPEGs | `shared/media.ts` |
| Browsers that hand back noise or white instead of what was drawn (Firefox against tracking): ask `canDraw` before reading any canvas with a picture in it | `web/src/lib/honest.ts` |
| The star on artworks, holding it to pick a folder | `web/src/components/SaveButton.tsx`, `folderItem` in `web/src/lib/menu.ts` |
| The star on pictures of galleries and frames. People's own ones have the source `own`: only their owner can load them, so keep them out of everything shared (`fromSite`) / their files, copied for the collection (tested in `test/star.test.ts`) | `web/src/lib/star.ts`, `PicStar` in `gallery/Tile.tsx`, `starsIn` in `web/src/lib/drag.ts` / `adopt` in `server/board.ts`, `collect` in `server/files.ts` |
| Collection and its folders (server / client) | `server/board.ts` / `web/src/state/library.ts`, `web/src/blocks/saved.tsx` |
| Folders that fill themselves by tag or artist (rules, filed by the server on save; tested in `test/browser/sorting.mjs`) / sorting the unsorted one at a time, full screen | `shared/rules.ts`, `server/board.ts`, `saved/Rules.tsx` / `web/src/blocks/saved/Sort.tsx` |
| SFW-only folders: keeping others out (`explicit` has to be false) / finding out a missing rating | `admit` in `server/board.ts`, `putInFolder`, `setSfw` in `library.ts` / `isExplicit` in `web/src/lib/details.ts`. Shared ones: `/sfw` in `server/albums.ts`, `setAlbumSfw` in `albums.ts` |
| Choosing several artworks / carrying several in one drag | `Picking` in `web/src/blocks/ArtWall.tsx`, `saved.tsx` / `dragArt`, `artsIn` in `web/src/lib/drag.ts` |
| The collection's search and counting / comparing pictures to find duplicates / how all that looks | `web/src/lib/sift.ts` / `web/src/lib/alike.ts` / `web/src/blocks/saved/` |
| Picking from the collection or a folder, for blocks that play or draw from it | `web/src/lib/pool.tsx` |
| Pictures dropped, pasted or picked into a block | `web/src/lib/intake.ts` |
| Galleries: one per block and board, copied when a block is copied or leaves a shared board, `bind` (server, addresses under `/gallerys` / client) / what can be dropped, and how it's copied | `server/galleries.ts`, `keep` in `server/files.ts` / `web/src/state/galleries.ts`, `web/src/blocks/gallery.tsx` / `web/src/lib/pictures.ts` |
| A gallery in rows: only what's near the view is there, sliding, coming and going / the arithmetic. Tested with hundreds in `test/browser/gallery-many.mjs` | `web/src/blocks/gallery/Rows.tsx` / `seats`, `inside` in `web/src/lib/pinboard.ts` |
| Frame (one picture or video, dropped on the canvas; kept as a gallery of one) | `web/src/state/frames.ts`, `web/src/blocks/frame.tsx`, `dropping` in `web/src/components/Canvas.tsx`, `shapeOf` in `BlockFrame.tsx` |
| Pictures dragged out of the browser, into Discord or a folder: the whole one has to be in the `<img>` when the drag starts (`usePull`, or the class `pull` where it already is; never `draggable={false}` on those) / checked in `test/browser/drag-away.mjs` | `web/src/lib/pull.ts` |
| A gallery's free layout: pictures, dragging, zoom / arithmetic / places, live moves | `web/src/blocks/gallery/Free.tsx` / `web/src/lib/pinboard.ts` / `placePics`, `useShifts` in `web/src/state/galleries.ts` |
| Stored files, avatars / favourite GIFs / sending big files in pieces (`PIECE`, proxies refuse more than 1 MB) | `server/files.ts` / `server/gifs.ts` / `/uploads` in `server/files.ts`, `inPieces` in `web/src/lib/upload.ts` |
| Shared folders (server / client) | `server/albums.ts` / `web/src/state/albums.ts`, `web/src/blocks/saved.tsx` |
| “Drop here”: whether something is held over a drop zone, and that it ends (`useOver`, use it for every new one; tested in `test/browser/drag-out.mjs`) | `web/src/lib/over.ts` |
