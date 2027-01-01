# anichip

An anime player for Windows. Pick a show, press play, and it remembers where you stopped.

### <picture><img src="images/download.svg" width="24" align="absmiddle" alt=""></picture> [Download anichip](https://github.com/RafaelChipitelli/anichip/releases/latest/download/anichip-setup.exe)

One file with everything inside. No account, no setup, nothing else to install.
Free and open source: use it, change it, share it.

![The home screen, ready to continue an episode](images/home.jpg)

## What it does

- **Continues where you stopped**, at the same episode and minute.
- **Goes to the next episode in the same window**, and skips the opening and the ending.
- **Suggests what to watch next**, from the shows you watch and from what is popular now.
- **Subtitles in 20 languages**, when the episode has them. Choose yours once, for every show.
- **Shows when each episode came out**, when the next one airs, and the season of each show.
- **Finds shows** by name, season, year or tag, from 1940 to what is only announced.
- **Updates itself** with one click.

## Install

1. [Download `anichip-setup.exe`](https://github.com/RafaelChipitelli/anichip/releases/latest/download/anichip-setup.exe) and open it.
2. Windows may say **"Windows protected your PC"**. Click **More info**, then **Run anyway**. It says that because the installer has no paid signing certificate.
3. Click through to **Install**. It does not ask for an administrator password.
4. Open **anichip** from the desktop icon or the Start menu.

## What you need

- Windows 10 or 11, 64-bit
- An internet connection
- About 200 MB of free space
- Google Chrome or Microsoft Edge (Edge already comes with Windows)

## How to use it

1. **Find a show.** Search by name, or look through **Latest**, **Popular** and **Season**.
2. **Click an episode.** The video opens in its own window after a few seconds, with subtitles.
3. **Close it whenever you want.** Next time, **Continue** opens the same episode at the same minute.

The big picture at the top of **Continue** goes through your last shows, some like them and some popular ones. Click its left or right side to go back or forward.

An episode counts as watched once you have seen 80% of it. To mark one by hand, click the circle on its picture; the episodes before it are marked too.

![Episodes of a show, with their dates and the watched ones marked](images/episodes.jpg)

![Browsing a season by year and tags](images/season.jpg)

### Subtitles in your language

Choose the language in **Subtitles**, at the top of the app. It applies to every show. To change it during an episode, press `J` in the video window.

Not every episode has every language. Most new shows have many, older ones may have only English. When yours is missing, the episode opens in English and the app tells you.

### Next episode, opening and ending

When the ending starts, **Next episode** shows up at the top right. It opens the next one in the same window. If you do not click it, the video waits for you at the end.

**Skip opening** and **Skip ending** show up when those parts start. Some episodes do not have their times, so the buttons do not appear there.

### Keys in the video window

| Key | What it does |
|---|---|
| `Space` or a click | Pause or play |
| `F` | Full screen |
| `←` `→` | Back or forward 5 seconds |
| `↓` `↑` | Back or forward 1 minute |
| `9` `0` | Volume down or up |
| `N` | Next episode |
| `Enter` | Skip the opening or the ending |
| `J` | Next subtitle language |
| `V` | Hide or show subtitles |
| `Q` | Close and save your place |

## Updates

When there is a new version, **New update available** shows up at the top of the app. Click **Update now** and it does the rest. Your list and your place in each episode stay as they are.

## If something goes wrong

- **Windows blocks a file and there is no "Run anyway".** That is Smart App Control, which some Windows 11 computers have on. It can block programs without a paid signing certificate, such as this installer or its uninstaller, and it has no exception for a single app. You can still [run anichip from the code](#run-from-the-code).
- **An episode does not open.** Wait a minute and try again, since the video site may be down. If it keeps happening, check for an update.
- **An episode is missing.** New ones can take a few hours to appear after they air.
- **There is no "New update available".** Close the app and open it again. You can also download the installer from this page and run it over the version you have.

## Uninstall

Go to **Settings > Apps > Installed apps**, find **anichip** and choose **Uninstall**. Your watch history stays in `%LOCALAPPDATA%\anichip`, in case you come back. Delete that folder to erase it.

## Good to know

- Your watch history is saved only on your computer.
- anichip is an unofficial personal project. It hosts no videos: they are streamed from a third-party website, which can change or stop working at any time. Whether you may watch them depends on the rules where you live.
- Show details come from [AniList](https://anilist.co), and pictures from [TheTVDB](https://thetvdb.com) and ani.zip. All artwork belongs to its owners.
- The installer includes [Node.js](https://nodejs.org), [mpv](https://mpv.io) (GPL) and [hls.js](https://github.com/video-dev/hls.js). Their licenses and source links are in the `licenses` folder of the installed app.

## Make it yours

I made anichip for free and I want it to stay free. [Fork it](https://github.com/RafaelChipitelli/anichip/fork)
and change anything you like: the look, the features, the name. You do not need to ask. If you make something
good and want it here too, open a pull request. Found a bug or have an idea? [Open an issue](https://github.com/RafaelChipitelli/anichip/issues).

The license is [GPL-3.0](LICENSE): you may use, change and share anichip, and if you share a changed version,
its code must be open under the same license. `provider.mjs` is a port of code from
[ani-cli](https://github.com/pystardust/ani-cli), which has that license too. The anime artwork, including the
app icon and the pictures on this page, belongs to its owners and is not covered by it.

## For developers

### Run from the code

You need [Node](https://nodejs.org) 20 or newer, and [mpv](https://mpv.io) on the PATH (`scoop install mpv`).

```sh
npm install
powershell -ExecutionPolicy Bypass -File shortcut.ps1   # puts an icon on the desktop
```

The icon runs `open.mjs`, which starts the server in the background when needed and opens the app in its
own window, with no terminal. The server keeps running after the window closes, and writes to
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

### Publish your own version

To give your fork its own installer and updates, first:

- Change the repository address in `update.mjs` and `installer/publish.ps1`.
- Create a signing key, and put the public part that this prints in `KEY` in `update.mjs`:

  ```sh
  node -e "const c=require('crypto'),k=c.generateKeyPairSync('ed25519');require('fs').mkdirSync('.data',{recursive:true});require('fs').writeFileSync('.data/update-key.pem',k.privateKey.export({type:'pkcs8',format:'pem'}),{flag:'wx'});console.log(k.publicKey.export({type:'spki',format:'der'}).toString('base64'))"
  ```

- Change `AppId` in `installer/anichip.iss`, so that it installs next to the original instead of over it.

Then, for each version:

1. Raise `version` in `package.json`.
2. Run `installer/publish.ps1`. Installed copies offer the update the next time they open.

### Installer

`installer/build.ps1` makes `dist/anichip-setup.exe`: anichip, Node and mpv in one file, for a Windows
computer that has none of them. It needs `scoop install mpv inno-setup` and `npm install`. The
installed app keeps its data in `%LOCALAPPDATA%\anichip`, which updating or removing it leaves alone.
`installer/publish.ps1` builds the version in `package.json` and publishes it in the releases of
this repository. Installed copies check there when they open and offer "Update now". They only accept
a version signed with `.data/update-key.pem`: without that file no update can be published, so keep a copy.
The installer has no Windows certificate, so Windows warns before running it. `paths.mjs` tells an
installed app from a checkout.

### Reaching it from the phone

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

### How it works

- `provider.mjs` scrapes search results, episode lists and stream sources. It is a port of the
  `hianime_*` functions of [ani-cli](https://github.com/pystardust/ani-cli) 5.1.7. When the site changes and this breaks, update ani-cli
  and diff those functions.
- `server.mjs` serves the UI and a JSON API, and proxies everything the player loads. The
  playlist host only answers with the embed site as `Referer`, and the segment CDN rejects any
  foreign `Origin`, so the browser cannot fetch either directly. Proxy URLs carry an HMAC
  signature, so the proxy only fetches what the server handed out. Video passes through the
  server: about 1 GB per 25-minute episode at 1080p.
- `subtitles.mjs` sorts the subtitles of an episode by language and picks the chosen one.
- `mpv.mjs` is for the computer the server runs on: there, clicking an episode opens it in mpv
  (which must be on the PATH) at the best quality. The position is saved to
  `.data/progress.json` every 5 seconds and when mpv closes; the next click resumes there. An
  episode counts as watched at 80%. Other devices keep the browser player, with their own history.
- `player.lua` draws the controls in the mpv window, in place of mpv's own. The times of the opening and the ending come from
  the video site, and from [AniSkip](https://api.aniskip.com/api-docs) when it has none. "Next" loads the
  episode in the same mpv, so full screen, volume and the subtitle language stay.
- `library.mjs` fills the home screen of that computer. Import reads the public MyAnimeList list of
  the user in `.data/config.json` (`{ "malUser": "name" }`) and the ani-cli history, matches both
  by the MyAnimeList id in the video address, and saves only what is confirmed on the page. It
  never writes to MyAnimeList or ani-cli. Covers and episode counts come from AniList.
- The Season page browses AniList by year, season and tags, most popular first, back to 1940 and
  ahead to what is only announced. With several tags a show must have all of them. Opening one looks it up on
  the provider by title and confirms it by MyAnimeList id; when that fails, the page links to the
  search. Marking an episode as watched marks the ones before it too, and unmarking it also
  unmarks the ones after it.
- A show's page gets the picture, title and date of each episode from ani.zip, and "More like this" from
  AniList's recommendations (or, before a show is out, the popular ones of its genres).
- The top of the home takes turns between the last two shows being watched, some that AniList users
  recommend to who likes them, and some popular ones; or the five most popular with nothing being watched. Its art is the promotional kind, from the page TheTVDB has for the series.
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
