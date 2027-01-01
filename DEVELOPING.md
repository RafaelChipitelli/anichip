# Developing anichip

How to run anichip from its code, change it, and publish your own version. To just use the app,
[download it](README.md).

## Run from the code

You need [Node](https://nodejs.org) 20 or newer, and [mpv](https://mpv.io) on the PATH (`scoop install mpv`).

```sh
npm install
powershell -ExecutionPolicy Bypass -File shortcut.ps1   # puts an icon on the desktop
```

The icon runs `open.mjs`, which starts the server in the background when needed and opens the app in its
own window, with no terminal. Installed copies use `anichip.exe` (`window/anichip.cs`): WebView2
with no title bar, where the page's header moves the window and has its buttons. A checkout, or a computer where that
does not open, gets a window of Chrome or Edge with a profile of its own. Both keep their data in `browser` in the data
folder. The server keeps running after the window closes, and writes to
`.data/server.log`. After changing a `.mjs` file, restart it; for `public/`, opening the window again is enough.

To run the server in a terminal instead:

```sh
npm start                   # http://127.0.0.1:8787, this computer only
node server.mjs --verbose   # same, logging one line per request (no query strings)
```

The computer itself needs no login. Other devices do: on start the server prints a login link with the
secret key. Open it once on each device: it sets a session cookie valid for a year. Keep the link private,
and never expose the server to the internet without real access control. The key lives in `.data/secret`
(gitignored); delete that file and restart to rotate it, which logs every device out.

## Publish your own version

To give your fork its own installer and updates, first:

- Change the repository address in `update.mjs`, `iphone/App.swift` and `installer/publish.ps1`.
- Create a signing key, and put the public part that this prints in `KEY` in `update.mjs`, and in `key` in
  `iphone/App.swift` without its first 16 characters:

  ```sh
  node -e "const c=require('crypto'),k=c.generateKeyPairSync('ed25519');require('fs').mkdirSync('.data',{recursive:true});require('fs').writeFileSync('.data/update-key.pem',k.privateKey.export({type:'pkcs8',format:'pem'}),{flag:'wx'});console.log(k.publicKey.export({type:'spki',format:'der'}).toString('base64'))"
  ```

- Change `AppId` in `installer/anichip.iss`, so that it installs next to the original instead of over it.

Then, for each version:

1. Raise `version` in `package.json`.
2. Push it to `main`, and wait for "iPhone app" in the Actions of the repository.
3. Run `installer/publish.ps1`. Installed copies offer the update the next time they open.

## Installer

`installer/build.ps1` makes `dist/anichip-setup.exe`: anichip, Node and mpv in one file, for a Windows
computer that has none of them. It needs `scoop install mpv inno-setup` and `npm install`. The
installed app keeps its data in `%LOCALAPPDATA%\anichip`, which updating or removing it leaves alone.
`installer/publish.ps1` builds the version in `package.json` and publishes it in the releases of
this repository. Installed copies check there when they open and offer "Update now". They only accept
a version signed with `.data/update-key.pem`: without that file no update can be published, so keep a copy.
The installer has no Windows certificate, so Windows warns before running it. `paths.mjs` tells an
installed app from a checkout.

The screens of the installer and the uninstaller are drawn by the code in `installer/anichip.iss`. Over an
installed copy it offers to update or repair it.

## The iPhone app

`iphone/` is the same app on an iPhone, with no computer behind it. `App.swift` shows the pages of `public/` in
a web view and makes the requests a page cannot make. `library.mjs`, `provider.mjs` and the others run inside
the page, unchanged; `iphone/www/` has only what is different there, such as the player and the touch. The episode most
likely next (of the first play button, or the one after the ending) is got ready before the tap (`prepare` in `phone.js`).

`node iphone/preview.mjs` opens it on the computer, inside the drawing of an iPhone, and loads it again when a file
changes. What is watched there is kept in `.data/iphone`. `iphone/build.sh` makes the real app and needs a Mac:
GitHub runs it on each push to `main` or `iphone-test`, and plays a video on a simulated iPhone. [IPHONE.md](IPHONE.md)
shows how to install it.

The pages update from inside the app: `publish.ps1` also puts them in the release as `anichip-iphone.json`, signed with
the same key. They replace the ones in the app, and are taken out again if they do not start (`Web` in `App.swift`).
`App.swift` itself changes only with the cable. When the pages start to need something new of it, raise `AnichipShell`
in `iphone/Info.plist`: older apps then ask to be installed from the PC in place of offering the update.
GitHub tries a good, an altered and a broken update on the simulated iPhone.

## The same history on every device

`sync.mjs` keeps `history.json` in a private repository, `<user>/anichip-history`, through GitHub's API. Each device
remembers how things were at its last sync, so a change made on either side is kept, also when something was
removed. Two devices writing at once is refused by GitHub, and the second one joins what the first wrote. The key is in
`.data/sync.json`. It is off until someone gives a key.

## MyAnimeList

`mal.mjs` adds each episode watched to the person's list, half a minute to a minute after it ends. It reads the entry
first and only moves it forward. It also sends the scores, and the shows paused or dropped (`notes.mjs`, kept in
`notes.json`), and once a day brings the scores given on the site. MyAnimeList does not let a Client ID be made public, so the code has none and the page
shows nothing of this without one. To use it, [register an app](https://myanimelist.net/apiconfig) of type `other` with
the redirect URLs `http://localhost:8787/mal` and `anichip://mal`, and with anichip closed put its Client ID in
`mal.json`, next to `progress.json`: `{"client":"..."}`. **MyAnimeList** then shows in the settings, and sync takes the
Client ID, but not the sign-in, to the other devices.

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
  `hianime_*` functions of [ani-cli](https://github.com/pystardust/ani-cli) 5.1.7. When the site changes and this breaks, update ani-cli
  and diff those functions.
- `miruro.mjs` does the same with another site, the backup, as a port of the `miruro_*` functions of ani-cli 5.2.4.
  `videos.mjs` decides between the two: the backup answers when the first site fails, takes over 8 seconds or has
  no episodes. A show keeps its id of the first site, so its history stays one; a show first opened from the
  backup has the id `mal-<MAL id>`, and plays from the first site again once that is back.
- `server.mjs` serves the UI and a JSON API, and proxies everything the player loads. The
  playlist host only answers with the embed site as `Referer`, and the segment CDN rejects any
  foreign `Origin`, so the browser cannot fetch either directly. Proxy URLs carry an HMAC
  signature, so the proxy only fetches what the server handed out. Video passes through the
  server: about 1 GB per 25-minute episode at 1080p.
- `subtitles.mjs` sorts the subtitles of an episode by language and picks the chosen one.
- `mpv.mjs` is for the computer the server runs on: there, clicking an episode opens it in mpv
  (which must be on the PATH) at the best quality. The position is saved to
  `.data/progress.json` every 5 seconds and when mpv closes; the next click resumes there. An
  episode counts as watched when its ending starts, or at 90%. Other devices that open this server in a browser keep the browser player, with their own history.
- mpv reads the playlist of the best quality from a file in the data folder (`readPlaylist` in `mpv.mjs`), which opens
  faster than the address. The server prepares one episode ahead: the one the button of an open show page plays, and the
  next one a minute before the ending. It is kept for 5 minutes, because the addresses expire.
- `player.lua` draws the controls in the mpv window, in place of mpv's own. The times of the opening and the ending come from
  the video site, and from [AniSkip](https://api.aniskip.com/api-docs) when it has none. "Next" loads the
  episode in the same mpv, so full screen, volume and the subtitle language stay.
- The English dub comes from the same site, which says how many episodes have one; they are always the first
  ones of a show. The choice is kept per show in the browser's `localStorage`, next to the settings of the gear.
- `library.mjs` fills the home screen of that computer. Import reads the public MyAnimeList list of
  the user in `.data/config.json` (`{ "malUser": "name" }`) and the ani-cli history, matches both
  by the MyAnimeList id in the video address, and saves only what is confirmed on the page. It
  never writes to MyAnimeList or ani-cli. Covers and episode counts come from AniList. The home is drawn from what is
  saved, at once, and again when the other devices or AniList have something newer.
- The Season page browses AniList by year, season and tags, most popular first, back to 1940 and
  ahead to what is only announced. With several tags a show must have all of them. Opening one looks it up on
  the provider by title and confirms it by MyAnimeList id; when that fails, the page links to the
  search. Marking an episode as watched marks the ones before it too, and unmarking it also
  unmarks the ones after it.
- `status.mjs` knows which of the outside sites work. Requests to them go through its `ask()`: one that fails
  gets its site tested, and only the test decides what the Service health page and the errors say.
- The page has its own right-click menu (`showMenu` in `public/app.js`), and favorites are saved in
  `.data/favorites.json`. A show removed from the history can be put back until the server stops.
- A show's page gets the picture, title and date of each episode from ani.zip, and "More like this" from
  AniList's recommendations (or, before a show is out, the popular ones of its genres).
- The top of the home takes turns between the last two shows being watched, some that AniList users
  recommend to who likes them, and some popular ones; or the five most popular with nothing being watched. Its art is the promotional kind, from the page TheTVDB has for the series.
- What AniList and ani.zip answer is saved in `.data/cache.json` (`cache.mjs`): pages show the saved
  answer at once and a newer one is fetched behind it. The server also fetches the tabs' lists
  before they are opened, because AniList takes only 30 requests a minute.
- A show's page is drawn at once from what is saved of it, its episodes included, and again when the newest answer
  differs. Where a show is on the provider (MyAnimeList id to provider id) is saved for a week, or until it has no episodes there.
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
