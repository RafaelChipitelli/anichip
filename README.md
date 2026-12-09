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
- Playback uses hls.js wherever it runs, iPhones on iOS 17.1+ included. Safari's native HLS
  player loads this provider's playlists and then fails with error 4 without fetching a segment.
- `subtitle-lines.json` lifts the English subtitles of shows that have subtitles burned into the
  picture. Each value is where the bottom of the subtitle sits, in percent of the video height.
  Keys are exact titles as the search shows them.
- Safari and Firefox place those cues themselves. Chromium ignores the cue alignment, so there
  the page draws the subtitles in an overlay and offers its own Fullscreen button, which keeps
  the overlay on screen. In the iPhone's fullscreen player the iOS caption style applies.
