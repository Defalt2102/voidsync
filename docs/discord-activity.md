# VoidSync inside Discord

A prototype: VoidSync opens in a voice or text channel as a Discord “Activity”. People sign in with Discord, and everyone in the channel shares one watchroom.

## Turning it on

The server needs https and three settings in `.env`, all from the same Discord application: `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` and `DISCORD_BOT_TOKEN`. If linking accounts and the bot work already, nothing changes. Set `PUBLIC_URL` too, as the test clip and “Open in browser” use it.

At [discord.com/developers/applications](https://discord.com/developers/applications), in that application:

1. **OAuth2**: there has to be at least one redirect. The one for linking accounts is fine, otherwise add `https://127.0.0.1`.
2. **Installation**: tick both “User Install” and “Guild Install”.
3. **Activities → URL Mappings**: prefix `/`, target your address without `https://`, such as `void.example.com`.
4. **Activities → Settings**: turn on “Enable Activities”, and tick the platforms to test on.
5. **App Testers**: invite everyone who should try it and isn't on the application's team. They have to accept.

Then in Discord: turn on Developer Mode (Settings → Advanced), join a voice channel on a server with fewer than 25 members, open the App Launcher and pick the application.

Until Discord has verified the application, only its team and testers can open it, and only on servers with fewer than 25 members.

## What to try

- **Play the test clip** comes from this server. It shows whether signing in and staying in step work, whatever Discord blocks.
- **A YouTube link.** Discord's sandbox lets its own YouTube Activity load `www.youtube.com`. Whether every application may is unknown. If not, a line above the picture says so.
- Vimeo, Twitch, SoundCloud and video files elsewhere are most likely blocked, and that line shows then too. The console names what was blocked (`[VoidSync] Discord blocked …`).

## Good to know

- Accounts made inside Discord have no password anyone knows. An admin can give them a temporary one, to use VoidSync in the browser.
- The channel's watchroom is an ordinary one: it's also in VoidSync, for everyone who was in it there.
- Leaving the Discord channel doesn't take someone off the watchroom.
