# VoidSync drag test

A test, separate from VoidSync: drag a picture from Danbooru straight into Discord, in full size. It shares nothing with `main` and is never released.

## Set up

1. [Download this branch](https://github.com/Defalt2102/voidsync/archive/refs/heads/drag-test.zip) and unpack it.
2. Open `chrome://extensions` (Edge: `edge://extensions`) and turn on **Developer mode**.
3. Choose **Load unpacked** and pick the `extension` folder.
4. Reload any Danbooru pages that are already open.

It runs next to the VoidSync companion and only works on danbooru.donmai.us.

## Try it

1. Put the browser and Discord side by side, with a channel open that you can post in.
2. Rest the mouse on a picture until the line at the bottom says **Ready to drag**.
3. Drag it onto the chat in Discord. Don't send it yet.

Then click the extension's icon, choose **Way 2** and do the same again.

## What to report, for each way

- Did Discord show its upload screen while you were dragging?
- What arrived: a picture, a link or nothing?
- If a picture: is it as large as the line said, or just the small thumbnail?
- Does it work with a big picture too, of several MB?
- Discord's Windows app, or Discord in a browser?

## Good to know

- Pictures over 9.5 MB go in Danbooru's smaller size, because Discord takes up to 10 MB without Nitro.
- Only pictures, not videos.
- As in VoidSync, posts with tags that sexualise minors are left out.
