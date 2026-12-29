# VoidSync for Phoenix

A prototype. VoidSync's chat on the right side of the Discord Phoenix window: a small button in Discord's title bar opens and closes it, and it follows the window. The button can be dragged elsewhere.

It's a small Windows program of its own. Windows keeps its panel on top of Phoenix, and nothing is loaded into Discord or read from it. What it does with Discord's window is all in `src/windows.js`.

- **What it shows** is the first Chat block of your boards, in the page for one block (`?widget=`). So it needs no new server version.
- **Which window** is decided in `src/choose.js`. If it's the wrong one, there's "Attach to" in its menu next to the clock.
- **Keys:** Ctrl+Alt+P opens and closes the chat. Its left edge can be dragged.
- **Build:** each push to the branch `phoenix` builds it on GitHub, tries it on a window that stands in for Phoenix, and keeps the installer with the run.

Not there yet: notifications and sounds, starting with Windows, updates, and chats without a Chat block.
