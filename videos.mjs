// Where the episodes come from: the site of provider.mjs and, when that one fails, miruro.mjs.
// A show keeps its id of the site whoever answers, so the history does not notice. One that was first
// opened from the backup is "mal-<MAL id>".
import { REFRESH, drop, keep, peek, put } from "./cache.mjs";
import * as spare from "./miruro.mjs";
import { progress } from "./mpv.mjs";
import * as site from "./provider.mjs";
import { isDown } from "./status.mjs";
import { joinLines, toVtt } from "./subtitles.mjs";

const PATIENCE = 8000; // the site gets this long before the backup is asked
const DAY = 24 * 60 * 60 * 1000;

// What `first` answers, or else `second`. When both fail, the error is the one of `first`.
async function either(keys, first, second, enough = Boolean) {
  const answer = keys.map(isDown).includes(true) ? null : first();
  if (answer) {
    const got = await Promise.race([answer, new Promise((resolve) => setTimeout(resolve, PATIENCE, null))]).catch(() => null);
    if (got !== null && enough(got)) return got;
    answer.catch(() => {}); // it may still fail while the backup answers
  }
  try {
    const got = await second();
    if (enough(got)) return got;
  } catch (err) {
    console.error(`backup: ${err.message}`);
  }
  return answer ?? first();
}

const ownMal = (id) => Number(id?.match(/^mal-(\d+)$/)?.[1]) || null;
export const knownMal = (id) => ownMal(id) ?? progress[id]?.malId ?? peek(`mal ${id}`);
export async function malId(id) {
  const known = knownMal(id);
  if (known) return known;
  const found = await site.malId(id);
  if (found) put(`mal ${id}`, found);
  return found;
}

// As search() of provider.mjs. What was typed is asked again when Enter opens all the results.
export async function search(query, dub = false) {
  const key = `find${dub ? " dub" : ""} ${query.trim().toLowerCase()}`;
  const list = await keep(key, () => site.search(query, dub), REFRESH, true);
  if (!list.length) drop(key); // the site may have it in a minute
  return list;
}

// The same name, whatever the case, the spaces and the signs in it.
const bare = (name) => (name ?? "").toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu, "");
// The site's entry for a MAL id, by title. The id in the video address confirms the match, which takes
// two requests, so the results with the very name of the show are tried before the others.
async function lookUp(mal, meta) {
  const names = [meta.title, meta.romaji].map(bare).filter(Boolean);
  const titles = [...new Set([meta.title, meta.romaji, ...meta.synonyms.filter((t) => /^[\x20-\x7e]+$/.test(t)).slice(0, 3)])].filter(Boolean);
  const named = (r) => [r.title, r.romaji].some((t) => names.includes(bare(t)));
  const confirmed = async (list) => {
    for (const { id, title, dub } of list) {
      if ((await malId(id)) !== mal) continue;
      put(`dub ${id}`, dub);
      return { id, title };
    }
    return null;
  };
  for (const title of titles.slice(0, 2)) {
    const found = await confirmed((await search(title)).filter(named).slice(0, 3));
    if (found) return found;
  }
  for (const title of titles) {
    const found = await confirmed((await search(title)).slice(0, 3));
    if (found) return found;
  }
  return null;
}
export async function onSite(mal, meta) {
  const known = peek(`site ${mal}`);
  if (known) return known;
  const found = await lookUp(mal, meta);
  if (found) put(`site ${mal}`, found);
  return found;
}

// The backup's entry for a show: { id, dub }.
async function onSpare(id, mal, meta) {
  mal ??= await malId(id);
  if (!mal) throw new Error(`No MyAnimeList id for ${id}.`);
  meta ??= progress[id]?.meta ?? peek(mal);
  const names = [meta?.title, meta?.romaji, progress[id]?.title, ownMal(id) ? null : id?.replace(/-\d+$/, "").replaceAll("-", " ")].filter(Boolean);
  return keep(`spare ${mal}`, () => spare.find(mal, new Set([...names, ...names.map((n) => n.replace(/ Season \d+.*| \(.*|[:.].*/g, ""))])), DAY);
}

// { id, title } of a show that has only a MAL id so far, or null.
export const find = (mal, meta) => either(["site"], () => onSite(mal, meta), async () => {
  await onSpare(null, mal, meta);
  return { id: `mal-${mal}`, title: meta.title };
});

// The id on the site, which a show first opened from the backup has to be looked up for.
async function siteId(id) {
  const mal = ownMal(id);
  const meta = mal && (progress[id]?.meta ?? peek(mal));
  return mal ? meta && (await keep(`site ${mal}`, () => lookUp(mal, meta)))?.id : id;
}

const places = new Map(); // epId -> { id, ep }
const place = (id, list) => { for (const { epId, ep } of list) places.set(epId, { id, ep }); };
export async function episodes(id) {
  const list = await either(["site"], async () => {
    const own = await siteId(id);
    const found = own ? await site.episodes(own) : [];
    const mal = knownMal(id);
    if (own && !found.length && peek(`site ${mal}`)?.id === own) { // it has another id there now
      drop(`site ${mal}`);
      drop(`mal ${own}`);
    }
    return found;
  }, async () => {
    const own = (await onSpare(id)).id;
    return keep(`spare episodes ${own}`, () => spare.episodes(own));
  }, (found) => found.length > 0);
  place(id, list);
  if (list.length) put(`list ${id}`, list);
  return list;
}

// How many episodes have an English dub. That changes little, and the page that says it is a slow one.
export const dubbed = (id) => keep(`dub ${id}`, () => either(["site"], async () => {
  const own = await siteId(id);
  return own ? site.dubbed(own) : null;
}, async () => (await onSpare(id)).dub, (count) => count !== null), REFRESH, true);

// What is saved of a show's episodes() and dubbed(), however old; null for what is not.
export function savedEpisodes(id) {
  const list = peek(`list ${id}`);
  if (list) place(id, list);
  return { list, dub: peek(`dub ${id}`) };
}

// As source() of provider.mjs, with the text of the master playlist, which shows that the video is there.
export async function source(epId, dub = false) {
  const [, own, number] = epId.match(/^spare:(.+):([\d.]+)$/) ?? [];
  if (own) return spare.source(own, number, dub);
  const place = places.get(epId);
  return either(["site", "video"], async () => {
    const file = await site.source(epId, dub, place && { mal: knownMal(place.id), ep: place.ep });
    const playlist = await site.fetchText(file.master, file.referer);
    if (!playlist.startsWith("#EXTM3U")) throw new Error("No playlist at the address of the video");
    return { ...file, playlist };
  }, async () => {
    if (!place) throw new Error(`Episode ${epId} was not listed.`);
    return spare.source((await onSpare(place.id)).id, place.ep, dub);
  });
}

// The text of one of the subtitles of source().
export const subtitleText = async (src, { referer, backup }, retry) => joinLines(toVtt(await site.fetchText(src, referer, retry, backup)));
