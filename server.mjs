// Private anime player for the phone. Serves the UI, a small JSON API on top of
// provider.mjs, and a proxy for the HLS playlists, segments and subtitles.
//
// Everything the player loads goes through this server: the playlist host refuses requests
// without the embed site as Referer, and the segment CDN refuses any foreign Origin header,
// which a browser always sends on the cross-origin requests hls.js makes.
import { createServer } from "node:http";
import { Readable } from "node:stream";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { extname, join } from "node:path";
import { allTags, backdrops, browse, canImport, extras, favorite, favorites, forget, importOptions, importShows, latest, library, links, mark, recommended, restore, savedShow, searchShows, show, warm, unmark } from "./library.mjs";
import { malState, signIn, signOut, tellMal } from "./mal.mjs";
import { getReady, isOpen, isPlaying, play, progress } from "./mpv.mjs";
import { note, notes } from "./notes.mjs";
import { DATA, ROOT } from "./paths.mjs";
import { explain, status, test } from "./status.mjs";
import { startSync, stopSync, sync, syncChanges, syncFirst, syncState, synced } from "./sync.mjs";
import { pick } from "./subtitles.mjs";
import { check, forget as dropUpdate, prepare, update } from "./update.mjs";
import { UA, dubbedShows, fetchText } from "./provider.mjs";
import { episodes, source, subtitleText } from "./videos.mjs";

const PORT = Number(process.env.PORT ?? 8787);
// Local only by default; `--lan` opens it to the other devices on the network.
const HOST = process.env.HOST ?? (process.argv.includes("--lan") ? "0.0.0.0" : "127.0.0.1");
const SECRET_FILE = join(DATA, "secret");
const COOKIE = "ani_session";
const ONE_YEAR = 60 * 60 * 24 * 365;

// The secret is both the login key and the HMAC key for session and media tokens.
function loadSecret() {
  if (!existsSync(SECRET_FILE)) writeFileSync(SECRET_FILE, randomBytes(24).toString("hex"));
  return readFileSync(SECRET_FILE, "utf8").trim();
}
const SECRET = loadSecret();
const hmac = (value) => createHmac("sha256", SECRET).update(value).digest("base64url");
const SESSION_VALUE = hmac("session-v1");
const SESSION_COOKIE = { "Set-Cookie": `${COOKIE}=${SESSION_VALUE}; Max-Age=${ONE_YEAR}; Path=/; HttpOnly; SameSite=Lax` };

// Vertical position of the subtitle bottom edge, in percent of the video height, for shows
// with burned-in subtitles. Keys are exact titles from the search results.
const SUBTITLE_LINES = JSON.parse(readFileSync(join(ROOT, "subtitle-lines.json"), "utf8"));

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

function hasSession(req) {
  const cookies = Object.fromEntries(
    (req.headers.cookie ?? "").split(";").map((c) => c.trim().split("=")).filter((p) => p.length === 2),
  );
  return safeEqual(cookies[COOKIE] ?? "", SESSION_VALUE);
}

// Media tokens carry what the proxy needs (upstream url, referer, if it is the backup, subtitle line), signed so
// the proxy only ever fetches what this server handed out.
function signToken(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${hmac(body)}`;
}
function readToken(token) {
  const [body, sig] = token.split(".");
  if (!body || !sig || !safeEqual(sig, hmac(body))) return null;
  return JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
}

// Points every playlist entry at this proxy: nested playlists at /m/, binary data (segments,
// keys, init sections) at /g/.
function rewritePlaylist(text, baseUrl, referer, backup) {
  const isMaster = text.includes("#EXT-X-STREAM-INF");
  const proxied = (uri) => {
    const u = new URL(uri, baseUrl).href;
    return isMaster ? `/m/${signToken({ u, r: referer, b: backup })}` : `/g/${signToken({ u, ...(backup && { r: referer }) })}`;
  };
  // The provider declares a 10s target duration but has segments up to ~16s. The HLS spec
  // requires the target to cover every segment, and Safari's native player refuses to play
  // otherwise (hls.js does not care), so raise the target to the longest segment.
  const longest = Math.max(0, ...[...text.matchAll(/^#EXTINF:([\d.]+)/gm)].map((m) => Number(m[1])));
  return text
    .split(/\r?\n/)
    .map((line) => {
      if (line.startsWith("#EXT-X-TARGETDURATION:")) {
        return `#EXT-X-TARGETDURATION:${Math.max(Number(line.split(":")[1]), Math.ceil(longest))}`;
      }
      if (!line || line.startsWith("#")) {
        return line.replace(/URI="([^"]+)"/, (_, uri) => `URI="${proxied(uri)}"`);
      }
      return proxied(line);
    })
    .join("\n");
}

// Streams one segment from the CDN, passing Range through so seeking stays cheap.
async function proxySegment(req, res, { u: url, r: referer }) {
  const abort = new AbortController();
  res.on("close", () => abort.abort());
  const headers = { "User-Agent": UA, ...(referer && { Referer: referer, Origin: new URL(referer).origin }) };
  if (req.headers.range) headers.Range = req.headers.range;
  const up = await fetch(url, { headers, signal: abort.signal });
  const out = { "Content-Type": "video/mp2t", "Cache-Control": "private, max-age=3600", "Accept-Ranges": "bytes" };
  for (const h of ["content-length", "content-range"]) {
    if (up.headers.has(h)) out[h] = up.headers.get(h);
  }
  res.writeHead(up.status, out);
  Readable.fromWeb(up.body).on("error", () => res.destroy()).pipe(res);
}

// Puts every cue's bottom edge at `line` percent, so it sits above burned-in subtitles.
function positionCues(vtt, line) {
  if (line == null) return vtt;
  return vtt.replace(/^((?:\d+:)?\d+:\d+\.\d+\s+-->\s+(?:\d+:)?\d+:\d+\.\d+)[^\n\r]*/gm, `$1 line:${line}%,end`);
}

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".png": "image/png" };
const STATIC = {
  "/": "public/index.html",
  "/app.js": "public/app.js",
  "/style.css": "public/style.css",
  "/app.ico": "public/app.ico",
  ...Object.fromEntries(["myanimelist.svg", "anilist.svg", "livechart.png", "kitsu.svg"].map((f) => [`/sites/${f}`, `public/sites/${f}`])),
  "/vendor/hls.min.js": "node_modules/hls.js/dist/hls.min.js",
};

function send(res, status, body, type = "text/plain; charset=utf-8", extra = {}) {
  res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store", ...extra });
  res.end(body);
}
// mpv opens on this computer, so only a browser on it may ask for that. Tailscale forwards the
// phone's requests from this machine too, but adds the forwarding header. The host check keeps
// out websites that point their own name at 127.0.0.1.
const isThisComputer = (req) =>
  [`127.0.0.1:${PORT}`, `localhost:${PORT}`].includes(req.headers.host) &&
  ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress) && !req.headers["x-forwarded-for"];
const json = (res, data) => send(res, 200, JSON.stringify(data), "application/json");

async function handle(req, res) {
  const url = new URL(req.url, "http://localhost");
  const path = url.pathname;

  if (path === "/login") {
    if (!safeEqual(url.searchParams.get("key") ?? "", SECRET)) return send(res, 403, "Wrong key.");
    return send(res, 302, "", "text/plain", { ...SESSION_COOKIE, Location: "/" });
  }

  // MyAnimeList sends the browser here after the sign-in, which mal.mjs knows to be the one started here.
  if (path === "/mal" && isThisComputer(req)) {
    const text = await signIn(url.href).then(() => "Signed in to MyAnimeList. You can close this tab and go back to anichip.", (err) => err.message);
    return send(res, 200, text);
  }

  // Media routes are authorized by their signed token, so native players need no cookie.
  if (path.startsWith("/m/") || path.startsWith("/s/") || path.startsWith("/g/")) {
    const payload = readToken(path.slice(3));
    if (!payload) return send(res, 403, "Bad token.");
    if (path.startsWith("/g/")) return proxySegment(req, res, payload);
    if (path.startsWith("/m/")) {
      const text = await fetchText(payload.u, payload.r, true, payload.b);
      return send(res, 200, rewritePlaylist(text, payload.u, payload.r, payload.b), "application/vnd.apple.mpegurl");
    }
    const text = await subtitleText(payload.u, { referer: payload.r, backup: payload.b });
    return send(res, 200, positionCues(text, payload.line), "text/vtt; charset=utf-8");
  }

  // No login on the computer itself: opening the page starts the session. The other requests
  // still need its cookie, which a different site open in the browser cannot send.
  if (path === "/" && isThisComputer(req)) {
    return send(res, 200, readFileSync(join(ROOT, STATIC["/"])), MIME[".html"], SESSION_COOKIE);
  }

  if (!hasSession(req)) {
    return send(res, 401, "Locked. Open the login link printed by the server once on this device.");
  }

  if (path === "/api/search") return json(res, await searchShows(url.searchParams.get("q") ?? "", url.searchParams.has("dub")));
  if (path === "/api/dubbed") return json(res, await dubbedShows(Number(url.searchParams.get("page")) || 1));
  if (path === "/api/episodes") return json(res, await episodes(url.searchParams.get("id") ?? ""));
  if (path === "/api/source") {
    const { master, referer, subtitles, dub, backup } = await source(url.searchParams.get("epId") ?? "", url.searchParams.has("dub"));
    const subtitle = pick(subtitles, url.searchParams.get("lang") ?? undefined);
    const line = SUBTITLE_LINES[url.searchParams.get("title") ?? ""] ?? null;
    return json(res, {
      master: `/m/${signToken({ u: master, r: referer, b: backup })}`,
      subtitle: subtitle && `/s/${signToken({ u: subtitle.src, r: referer, b: backup, line })}`,
      lang: subtitle?.lang ?? null,
      dub,
    });
  }

  // With `synced`, once what the other devices did is here, if that is on its way.
  if (path === "/api/progress" && url.searchParams.has("synced")) await synced;
  if (path === "/api/progress") return json(res, { mpv: isThisComputer(req), shows: progress, favorites, notes: isThisComputer(req) ? notes : {} });
  // All the services as they are known, or, with POST, one of them tested now.
  if (path === "/api/status") {
    const key = url.searchParams.get("key");
    if (req.method !== "POST") return json(res, status());
    return status().some((s) => s.key === key) ? json(res, await test(key, true)) : send(res, 404, "Not found.");
  }
  if (path === "/api/links") return json(res, await links(Number(url.searchParams.get("malId")), url.searchParams.get("title") ?? ""));
  if (path === "/api/extras") return json(res, await extras(Number(url.searchParams.get("malId"))));
  if (path === "/api/recommended") return json(res, isThisComputer(req) ? await recommended() : []);
  if (path === "/api/backdrops") return json(res, await backdrops(Number(url.searchParams.get("malId"))));
  if (path === "/api/latest") {
    const days = Number(url.searchParams.get("days"));
    return json(res, await latest([1, 7, 30].includes(days) ? days : 1, url.searchParams.has("fresh")));
  }
  if (path === "/api/tags") return json(res, await allTags());
  if (path === "/api/browse") {
    const { year, season, upcoming, trending, page } = Object.fromEntries(url.searchParams);
    return json(res, await browse({ year, season, upcoming, trending, page, tags: url.searchParams.getAll("tag") }));
  }
  if (path === "/api/show") {
    const malId = Number(url.searchParams.get("malId")) || null;
    const asked = { id: url.searchParams.get("id") ?? undefined, malId };
    return json(res, url.searchParams.has("saved") ? savedShow(asked) : await show(asked)); // `saved`: only what is known already
  }
  if (path === "/api/mark" && req.method === "POST" && isThisComputer(req)) {
    const { id, title, ep, done } = Object.fromEntries(url.searchParams);
    await mark({ id, title, ep, done: done === "true" });
    return json(res, {});
  }
  if (path === "/api/unmark" && req.method === "POST" && isThisComputer(req)) {
    unmark();
    return json(res, {});
  }
  if (["/api/forget", "/api/restore"].includes(path) && req.method === "POST" && isThisComputer(req)) {
    (path === "/api/forget" ? forget : restore)(url.searchParams.get("id"));
    return json(res, {});
  }
  if (path === "/api/favorite" && req.method === "POST" && isThisComputer(req)) {
    const { id, malId, title, on } = Object.fromEntries(url.searchParams);
    await favorite({ id, malId: Number(malId) || null, title, on: on === "true" });
    return json(res, favorites);
  }
  if (path === "/api/note" && req.method === "POST" && isThisComputer(req)) {
    const { id, malId, state, score } = Object.fromEntries(url.searchParams);
    if (state && id && isPlaying(id)) throw new Error("This show is playing. Close the video first.");
    note({ id, malId: Number(malId) || null, state, score });
    return json(res, {});
  }
  // The key comes in the body, so that it is in no address. POST without one syncs now; DELETE turns it off.
  if (path === "/api/sync" && isThisComputer(req)) {
    if (req.method === "POST") {
      let key = "";
      for await (const chunk of req) key += chunk;
      await (key ? startSync(key) : sync());
    }
    if (req.method === "DELETE") stopSync();
    return json(res, syncState());
  }
  if (path === "/api/mal" && isThisComputer(req)) {
    if (req.method === "DELETE") signOut();
    return json(res, malState(`http://localhost:${PORT}/mal`));
  }
  // With `now` it is what is saved, at once. Without, the newest: it may wait for the other devices and AniList.
  if (path === "/api/library") {
    const mpv = isThisComputer(req);
    if (mpv && !url.searchParams.has("now")) {
      await syncFirst();
      await library();
    }
    return json(res, { mpv, canImport: canImport(), shows: mpv ? progress : {}, favorites, notes: mpv ? notes : {} });
  }
  if (path === "/api/import" && isThisComputer(req)) {
    if (req.method !== "POST") return json(res, await importOptions());
    let body = "";
    for await (const chunk of req) body += chunk;
    return json(res, { gone: await importShows(JSON.parse(body)) });
  }
  if (path === "/api/update" && isThisComputer(req)) {
    const how = url.searchParams;
    if (how.has("busy")) return json(res, { busy: isOpen() }); // open.mjs asks before it installs one
    if (req.method === "POST" && how.has("get")) return json(res, (await prepare()) ?? {});
    if (req.method === "POST" && how.has("forget")) return json(res, (await dropUpdate()) ?? {});
    if (req.method === "POST") await update();
    return json(res, await check());
  }
  if (path === "/api/play" && req.method === "POST") {
    if (!isThisComputer(req)) return send(res, 403, "mpv only opens from the computer itself.");
    const { id, title, ep, epId, lang, name, dub, restart, ready } = Object.fromEntries(url.searchParams);
    if (ready !== undefined) { // not to open it, only to have it prepared
      if (!isPlaying(id)) getReady(epId, lang, dub !== undefined);
      return json(res, {});
    }
    return json(res, await play(id, title, ep, epId, { wanted: lang, name, dub: dub !== undefined, restart: restart !== undefined }));
  }

  const file = STATIC[path];
  if (file) return send(res, 200, readFileSync(join(ROOT, file)), MIME[extname(file)]);
  return send(res, 404, "Not found.");
}

// --verbose logs one line per request (no query strings, so the login key never shows).
const VERBOSE = process.argv.includes("--verbose");

createServer((req, res) => {
  if (VERBOSE) {
    const start = Date.now();
    res.on("close", () => {
      const ua = (req.headers["user-agent"] ?? "-").slice(0, 70);
      const end = res.writableFinished ? "" : " (aborted)";
      console.log(`${res.statusCode}${end} ${req.method} ${req.url.split("?")[0].slice(0, 28)} ${req.headers.range ?? ""} ${Date.now() - start}ms ${ua}`);
    });
  }
  handle(req, res).catch(async (err) => {
    console.error(`${req.method} ${req.url.slice(0, 80)}: ${err.message}`);
    if (res.headersSent) return;
    const { text, service } = await explain(err);
    send(res, 502, text, undefined, service && { "X-Service": service });
  });
}).listen(PORT, HOST, () => {
  const lan = Object.values(networkInterfaces()).flat()
    .filter((i) => i?.family === "IPv4" && !i.internal)
    .map((i) => i.address);
  const hosts = HOST === "0.0.0.0" ? lan : [HOST];
  warm();
  setInterval(warm, 10 * 60 * 1000);
  syncFirst();
  library(); // ready, most times, when the window asks
  setInterval(syncChanges, 60 * 1000);
  let caughtUp; // the scores of the other devices come before the ones of MyAnimeList
  setInterval(() => (caughtUp ??= sync()).then(tellMal), 30 * 1000);
  console.log(`anichip listening on ${HOST}:${PORT}`);
  console.log("Open one of these once on the phone to log in (keep it private):");
  for (const h of hosts) console.log(`  http://${h}:${PORT}/login?key=${SECRET}`);
});
