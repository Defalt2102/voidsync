# Application mode

| To change | Read |
| --- | --- |
| Application mode, instead of the canvas (`view` of the account, `useInApp`): what's open, switching / which boards, groups and blocks it shows / the frame / its parts: groups on the left, sidebar, open block with the corner player, you, friends, right side, settings / looks | `web/src/state/app.ts` / `web/src/components/app/places.ts` / `AppMode.tsx` / `Rail.tsx`, `Sidebar.tsx`, `Pane.tsx`, `UserPanel.tsx`, `People.tsx`, `Side.tsx`, `Settings.tsx` / `app-mode.css` (messages there have the class `flat`) |
| Blocks in Application mode's sidebar: dragging, holding two together for a group / where a drag goes, arithmetic (tested in `test/rows.test.ts`) / the same on the board | `components/app/Blocks.tsx` / `web/src/lib/rows.ts` / `rowsOf`, `arrange` in `components/app/places.ts`, `together` in `state/groups.ts` |
| Holding something dragged over a row of Application mode's sidebar opens it (`data-spring` on the row) | `web/src/lib/spring.ts` |
| Falling through a black hole when switching between canvas and Application mode (`setView`): showing it, painting galaxy and hole / where everything is at each moment (tested in `test/dive.test.ts`). Only scale, turn and fade there, so it stays smooth | `web/src/lib/dive.ts`, `dive.css` / `web/src/lib/fall.ts` |
| The popup that shows people Application mode, sent by an admin (tested in `test/pitch.test.ts`): who gets it / the popup | `server/pitch.ts` / `web/src/state/pitch.ts`, `web/src/components/Pitch.tsx`, `Advert` in `Admin.tsx`. The one about MyAnimeList shares all of it: `web/src/components/MalNews.tsx`, `MalPopup` in `Admin.tsx`, tested in `test/browser/mal-news.mjs` |
| The button between canvas and Application mode / the first question for new people, its pictures (real ones, take them again after bigger changes) | `web/src/components/ModeSwitch.tsx` / `ChooseLook.tsx`, `scripts/looks.mjs` |
| A group's own board (`chat` in `Desk`): it follows the group's members, made when first needed | `hub.groupBoard`, `/conversations/:id/board` in `server/desks.ts` |
