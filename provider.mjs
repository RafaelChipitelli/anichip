// Scraping for the hianime-style provider that ani-cli uses.
// Ported from the hianime_* functions of ani-cli 5.1.7 (~/scoop/apps/ani-cli/current/ani-cli).
// When this breaks, update ani-cli first (`scoop update ani-cli`) and diff those functions.

import { byLanguage } from "./subtitles.mjs";

const BASE = "https://hianime.at";
export const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
// The embed page ships its config as base64(json XOR this key).
const EMBED_KEY = Buffer.from("otaku-embed-v1");

// The provider allows 90 requests a minute. Over that it answers 429: wait and try once more.
export async function fetchText(url, referer, retry = true) {
  const headers = { "User-Agent": UA };
  if (referer) headers.Referer = referer;
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
  if (res.status === 429 && retry) {
    const wait = Math.min(Number(res.headers.get("retry-after")) || 30, 60);
    await new Promise((resolve) => setTimeout(resolve, wait * 1000));
    return fetchText(url, referer, false);
  }
  const text = await res.text();
  if (/<title>Just a moment/i.test(text)) throw new Error(`Blocked by Cloudflare: ${url}`);
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
  return text;
}

const decodeEntities = (s) =>
  s.replace(/&#039;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");

// Returns [{ id, title, romaji, cover, count }]. The id is the slug, e.g. "spare-me-great-lord-season-2-4313".
export async function search(query) {
  const page = await fetchText(`${BASE}/search?keyword=${encodeURIComponent(query)}`);
  // The top 10 sidebar repeats the result markup, so cut it off first.
  const main = page.split('id="main-sidebar"')[0];
  const results = [];
  for (const block of main.split('<div class="film-poster">').slice(1)) {
    const m = block.match(/<h3 class="film-name">\s*<a href="[^"]*\/([^"/]*)"\s*title="([^"]*)"/);
    if (!m) continue;
    results.push({
      id: m[1],
      title: decodeEntities(m[2]),
      romaji: decodeEntities(block.match(/data-jname="([^"]*)"/)?.[1] ?? ""),
      cover: block.match(/<img[^>]*?src="(https:[^"]+)"/)?.[1] ?? null,
      count: Number(block.match(/tick-eps">\s*(\d+)/)?.[1]) || null,
    });
  }
  return results;
}

// Returns [{ epId, ep }] sorted by episode number.
export async function episodes(id) {
  const numericId = id.split("-").pop();
  const page = (await fetchText(`${BASE}/api/theme/episode/list/${numericId}`)).replace(/\\/g, "");
  const list = [];
  for (const item of page.split("ep-item").slice(1)) {
    // Check the slug too: ids from the older provider have the same shape.
    const m = item.match(/data-number="([^"]*)"[\s\S]*?data-id="(\d+)"[\s\S]*?\/watch\/([^?"]+)\?ep=/);
    if (m && m[3] === id) list.push({ epId: m[2], ep: m[1] });
  }
  return list.sort((a, b) => Number(a.ep) - Number(b.ep));
}

function deobfuscate(blob) {
  const bytes = Buffer.from(blob, "base64");
  for (let i = 0; i < bytes.length; i++) bytes[i] ^= EMBED_KEY[i % EMBED_KEY.length];
  return bytes.toString("utf8");
}

// The address of the player page for one episode, or null when it has no usable server.
async function embedUrl(epId, mode) {
  const servers = (await fetchText(`${BASE}/api/theme/episode/servers?episodeId=${epId}`))
    .replace(/\\"/g, '"')
    .split("server-item");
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
  const embed = first && (await embedUrl(first.epId, "sub"));
  const found = Number(embed?.match(/\/mal\/(\d+)\//)?.[1]) || null;
  malIds.set(id, found);
  return found;
}

// Resolves one episode to { master, referer, subtitles: [{ lang, src }], times }, where times has
// the start and end of the opening (op) and the ending (ed), in seconds, when the site knows them.
export async function source(epId, mode = "sub") {
  const embed = await embedUrl(epId, mode);
  if (!embed) throw new Error(`No ZokoAnime ${mode} server for episode ${epId}`);
  // The stream host wants the embed site as referer.
  const referer = embed.replace(/^(https?:\/\/[^/]*).*/, "$1/");
  const blob = (await fetchText(embed)).match(/window\.__P="([^"]*)"/)?.[1];
  if (!blob) throw new Error(`No player config in ${embed}`);
  const json = deobfuscate(blob);
  const master = json.match(/"src":"([^"]*\.m3u8[^"]*)"/)?.[1];
  if (!master) throw new Error("No m3u8 in player config");
  const { subtitles, skip } = JSON.parse(json);
  const part = (t) => (t?.end > t?.start ? [t.start, t.end] : undefined);
  const times = { op: part(skip?.intro), ed: part(skip?.outro) };
  return { master, referer, subtitles: byLanguage(subtitles ?? []), times };
}
