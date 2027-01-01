// Scraping for the hianime-style provider that ani-cli uses.
// Ported from the hianime_* functions of ani-cli 5.1.7 (~/scoop/apps/ani-cli/current/ani-cli).
// When this breaks, update ani-cli first (`scoop update ani-cli`) and diff those functions.

import { ask, failure } from "./status.mjs";
import { byLanguage } from "./subtitles.mjs";

const BASE = "https://hianime.at";
export const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
// The embed page ships its config as base64(json XOR this key).
const EMBED_KEY = Buffer.from("otaku-embed-v1");
// The site moves, and its address then only sends each request on to the newer one. That one is asked
// directly for an hour, or until it fails or has nothing to show.
let home = { origin: BASE, until: 0 };

// The provider allows 90 requests a minute. Over that it answers 429: wait and try once more.
// `backup`: it is for miruro.mjs, whose servers also want Origin.
export async function fetchText(url, referer, retry = true, backup = false) {
  const headers = { "User-Agent": UA };
  if (referer) headers.Referer = referer;
  if (referer && backup) headers.Origin = new URL(referer).origin;
  const site = backup ? "backup" : url.startsWith(BASE) ? "site" : "video";
  const moved = site === "site" && Date.now() < home.until;
  const res = await ask(site, moved ? home.origin + url.slice(BASE.length) : url, { headers }).catch((err) => {
    if (moved) home.until = 0;
    throw err;
  });
  if (moved && !res.ok) home.until = 0;
  if (site === "site" && !moved && res.redirected && res.ok) home = { origin: new URL(res.url).origin, until: Date.now() + 60 * 60 * 1000 };
  if (res.status === 429 && retry) {
    const wait = Math.min(Number(res.headers.get("retry-after")) || (backup ? 3 : 30), 60);
    await new Promise((resolve) => setTimeout(resolve, wait * 1000));
    return fetchText(url, referer, false, backup);
  }
  const text = await res.text();
  if (/<title>Just a moment/i.test(text)) throw failure(site, new Error(`Blocked by Cloudflare: ${url}`), 403);
  if (res.status === 429) throw failure(site, new Error("HTTP 429"), 429);
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
  return text;
}

const decodeEntities = (s) =>
  s.replace(/&#039;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");

// Episodes with an English dub. They are always the first ones of the show.
const dubCount = (html) => Number(html.match(/tick-dub">[\s\S]*?(\d+)\s*<\/div>/)?.[1]) || 0;

// Returns [{ id, title, romaji, cover, count, dub }]. The id is the slug, e.g. "spare-me-great-lord-season-2-4313".
// With `dubbed`, only the shows that have an English dub.
export async function search(query, dubbed = false) {
  const list = results(await fetchText(`${BASE}/search?keyword=${encodeURIComponent(query)}${dubbed ? "&language=dub" : ""}`));
  if (!list.length) home.until = 0;
  return list;
}

// Every show with an English dub, the most popular first, 30 a page.
export async function dubbedShows(page) {
  const html = await fetchText(`${BASE}/filter?language=dub&page=${page}`);
  return { shows: results(html), more: html.includes(`page=${page + 1}"`) };
}

function results(page) {
  // The top 10 sidebar repeats the result markup, so cut it off first.
  const main = page.split('id="main-sidebar"')[0];
  const list = [];
  for (const block of main.split('<div class="film-poster">').slice(1)) {
    const m = block.match(/<h3 class="film-name">\s*<a href="[^"]*\/([^"/]*)"\s*title="([^"]*)"/);
    if (!m) continue;
    list.push({
      id: m[1],
      title: decodeEntities(m[2]),
      romaji: decodeEntities(block.match(/data-jname="([^"]*)"/)?.[1] ?? ""),
      cover: block.match(/<img[^>]*?src="(https:[^"]+)"/)?.[1] ?? null,
      count: Number(block.match(/tick-eps">\s*(\d+)/)?.[1]) || null,
      dub: dubCount(block),
    });
  }
  return list;
}

// Returns [{ epId, ep }] sorted by episode number. Several parts of anichip ask for the same list one
// after the other, so an answer serves for a minute.
const lists = new Map(); // id -> { at, list }
export function episodes(id) {
  const known = lists.get(id);
  if (known && Date.now() - known.at < 60000) return known.list;
  const list = listOf(id);
  lists.set(id, { at: Date.now(), list });
  list.then(({ length }) => {
    if (length) return;
    lists.delete(id);
    malIds.delete(id);
    home.until = 0;
  }, () => lists.delete(id));
  return list;
}
export const listUrl = (id) => `${BASE}/api/theme/episode/list/${id.split("-").pop()}`;
async function listOf(id) {
  const page = (await fetchText(listUrl(id))).replace(/\\/g, "");
  const list = [];
  for (const item of page.split("ep-item").slice(1)) {
    // Check the slug too: ids from the older provider have the same shape.
    const m = item.match(/data-number="([^"]*)"[\s\S]*?data-id="(\d+)"[\s\S]*?\/watch\/([^?"]+)\?ep=/);
    if (m && m[3] === id) list.push({ epId: m[2], ep: m[1] });
  }
  return list.sort((a, b) => Number(a.ep) - Number(b.ep));
}

// How many episodes of a show have an English dub; null when the site does not say.
export async function dubbed(id) {
  const info = (await fetchText(`${BASE}/${id}`)).match(/film-stats[\s\S]{0,1500}/)?.[0];
  return info ? dubCount(info) : null;
}

function deobfuscate(blob) {
  const bytes = Buffer.from(blob, "base64");
  for (let i = 0; i < bytes.length; i++) bytes[i] ^= EMBED_KEY[i % EMBED_KEY.length];
  return bytes.toString("utf8");
}

const serversOf = async (epId) => (await fetchText(`${BASE}/api/theme/episode/servers?episodeId=${epId}`))
  .replace(/\\"/g, '"')
  .split("server-item");

// The address of the player page for one episode, or null when it has no usable server.
function embedUrl(servers, mode) {
  // Only the ZokoAnime embed uses the format deobfuscate() understands.
  let hash = null;
  for (const s of servers) {
    const m = s.match(new RegExp(`data-type="${mode}"[\\s\\S]*?data-server-name="ZokoAnime"[\\s\\S]*?data-hash="([^"]*)"`));
    if (m) { hash = m[1]; break; }
  }
  return hash && Buffer.from(hash, "base64").toString("utf8").trim();
}

// MyAnimeList id of a show, which the player address of its episodes carries.
// Null when the show has no episodes or no such address.
const malIds = new Map();
export async function malId(id) {
  if (malIds.has(id)) return malIds.get(id);
  const [first] = await episodes(id);
  const embed = first && embedUrl(await serversOf(first.epId), "sub");
  const found = Number(embed?.match(/\/mal\/(\d+)\//)?.[1]) || null;
  malIds.set(id, found);
  return found;
}

// Resolves one episode to { master, referer, subtitles: [{ lang, src }], times, dub }, where times has
// the start and end of the opening (op) and the ending (ed), in seconds, when the site knows them.
// `dub` asks for the English dub; the answer has it false when the episode does not have one.
// With `mal` and `ep`, the player page is asked for where it usually is, while the site tells where it is.
export async function source(epId, dub = false, { mal, ep } = {}) {
  const usual = mal && `https://zokoanime.video/stream/mal/${mal}/${ep}/${dub ? "dub" : "sub"}`;
  const early = usual && fetchText(usual).catch(() => null);
  const servers = await serversOf(epId);
  const dubEmbed = dub ? embedUrl(servers, "dub") : null;
  const embed = dubEmbed ?? embedUrl(servers, "sub");
  if (!embed) throw new Error(`No ZokoAnime server for episode ${epId}`);
  // The stream host wants the embed site as referer.
  const referer = embed.replace(/^(https?:\/\/[^/]*).*/, "$1/");
  const blob = ((embed === usual && (await early)) || (await fetchText(embed))).match(/window\.__P="([^"]*)"/)?.[1];
  if (!blob) throw new Error(`No player config in ${embed}`);
  const json = deobfuscate(blob);
  const master = json.match(/"src":"([^"]*\.m3u8[^"]*)"/)?.[1];
  if (!master) throw new Error("No m3u8 in player config");
  const { subtitles, skip } = JSON.parse(json);
  const part = (t) => (t?.end > t?.start ? [t.start, t.end] : undefined);
  const times = { op: part(skip?.intro), ed: part(skip?.outro) };
  return { master, referer, subtitles: byLanguage(subtitles ?? []), times, dub: Boolean(dubEmbed) };
}
