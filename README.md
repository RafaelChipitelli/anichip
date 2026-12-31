# anichip

Private web player for watching anime on the phone. It searches the same provider that
[ani-cli](https://github.com/pystardust/ani-cli) uses, lists the episodes of a show and plays
them in the browser with English subtitles. It is meant for one person: keep the login link
private and never expose the server to the internet without real access control.

## Run

Requires Node 20 or newer.

```sh
npm install
npm start              # http://127.0.0.1:8787, this computer only
node server.mjs --verbose   # same, logging one line per request (no query strings)
```

On start the server prints a login link with the secret key. Open it once on each device: it
sets a session cookie valid for a year. The key lives in `.data/secret` (gitignored); delete
that file and restart to rotate it, which logs every device out.

On Windows, `powershell -ExecutionPolicy Bypass -File shortcut.ps1` puts an icon on the desktop.
It runs `open.mjs`, which starts the server in the background when needed and opens the app in its
own window, with no terminal. The computer itself needs no login link; other devices do. The
server keeps running after the window closes, and writes to `.data/server.log`.

## Installer

`installer/build.ps1` makes `dist/anichip-setup.exe`: anichip, Node and mpv in one file, for a Windows
computer that has none of them. It needs `scoop install mpv inno-setup` and `npm install`. The
installed app keeps its data in `%LOCALAPPDATA%\anichip`, which updating or removing it leaves alone.
`installer/publish.ps1` builds the version in `package.json` and publishes it in the public repository
`anichip-releases`. Installed copies check there when they open and offer "Update now". They only accept
a version signed with `.data/update-key.pem`: without that file no update can be published, so keep a copy.
The installer has no Windows certificate, so Windows warns before running it. `paths.mjs` tells an
installed app from a checkout.

## Reaching it from the phone

[Tailscale](https://tailscale.com) puts the phone and the computer on a private network and
gives the computer an HTTPS address that only the account's own devices can open. With
Tailscale running on both and HTTPS certificates enabled for the tailnet:

```sh
tailscale serve --bg 8787
```

That publishes `https://<computer>.<tailnet>.ts.net` and keeps working after a reboot. For the
first login on the phone, take the printed login link and swap `http://127.0.0.1:8787` for that
address.

`npm run lan` also listens on the local network over plain HTTP. It needs an inbound firewall
rule for TCP 8787 that names no program (with fnm, `node` runs from a different folder in every
terminal), and Safari in HTTPS-Only mode refuses it.

## How it works

- `provider.mjs` scrapes search results, episode lists and stream sources. It is a port of the
  `hianime_*` functions of ani-cli 5.1.7. When the site changes and this breaks, update ani-cli
  and diff those functions.
- `server.mjs` serves the UI and a JSON API, and proxies everything the player loads. The
  playlist host only answers with the embed site as `Referer`, and the segment CDN rejects any
  foreign `Origin`, so the browser cannot fetch either directly. Proxy URLs carry an HMAC
  signature, so the proxy only fetches what the server handed out. Video passes through the
  server: about 1 GB per 25-minute episode at 1080p.
- `mpv.mjs` is for the computer the server runs on: there, clicking an episode opens it in mpv
  (which must be on the PATH) at the best quality. The position is saved to
  `.data/progress.json` every 5 seconds and when mpv closes; the next click resumes there. An
  episode counts as watched at 80%. Other devices keep the browser player, with their own history.
- `library.mjs` fills the home screen of that computer. Import reads the public MyAnimeList list of
  the user in `.data/config.json` (`{ "malUser": "name" }`) and the ani-cli history, matches both
  by the MyAnimeList id in the video address, and saves only what is confirmed on the page. It
  never writes to MyAnimeList or ani-cli. Covers and episode counts come from AniList.
- The Season page browses AniList by year, season and tags, most popular first, back to 1940 and
  ahead to what is only announced. With several tags a show must have all of them. Opening one looks it up on
  the provider by title and confirms it by MyAnimeList id; when that fails, the page links to the
  search. Marking an episode as watched marks the ones before it too, and unmarking it also
  unmarks the ones after it.
- A show's page gets the picture and title of each episode from ani.zip, and "More like this" from
  AniList's recommendations (or, before a show is out, the popular ones of its genres).
- What AniList and ani.zip answer is saved in `.data/cache.json` (`cache.mjs`): pages show the saved
  answer at once and a newer one is fetched behind it. The server also fetches the tabs' lists
  before they are opened, because AniList takes only 30 requests a minute.
- Latest lists the episodes of the last day, week or month by AniList's airing times (the provider
  may take a few hours more to have one). Popular is AniList's trending order.
- Search joins the provider's results (English and romanized names) with AniList's, which also
  knows the original names in Japanese, Chinese or Korean.
- Playback uses hls.js wherever it runs, iPhones on iOS 17.1+ included. Safari's native HLS
  player loads this provider's playlists and then fails with error 4 without fetching a segment.
- `subtitle-lines.json` lifts the English subtitles of shows that have subtitles burned into the
  picture. Each value is where the bottom of the subtitle sits, in percent of the video height.
  Keys are exact titles as the search shows them.
- Safari and Firefox place those cues themselves. Chromium ignores the cue alignment, so there
  the page draws the subtitles in an overlay and offers its own Fullscreen button, which keeps
  the overlay on screen. In the iPhone's fullscreen player the iOS caption style applies.
