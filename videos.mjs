// Where the episodes come from: the site of provider.mjs and, when that one fails, miruro.mjs.
// A show keeps its id of the site whoever answers, so the history does not notice. One that was first
// opened from the backup is "mal-<MAL id>".
import { keep, peek, put } from "./cache.mjs";
import * as spare from "./miruro.mjs";
import { progress } from "./mpv.mjs";
import * as site from "./provider.mjs";
import { isDown } from "./status.mjs";
import { toVtt } from "./subtitles.mjs";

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
const knownMal = (id) => ownMal(id) ?? progress[id]?.malId ?? peek(`mal ${id}`);
export async function malId(id) {
  const known = knownMal(id);
  if (known) return known;
  const found = await site.malId(id);
  if (found) put(`mal ${id}`, found);
  return found;
}

// The site's entry for a MAL id, by title. The id in the video address confirms the match.
export async function onSite(mal, meta) {
  for (const title of new Set([meta.title, meta.romaji, ...meta.synonyms.filter((t) => /^[\x20-\x7e]+$/.test(t)).slice(0, 3)])) {
    for (const { id, title: name } of (await site.search(title)).slice(0, 3)) {
      if ((await malId(id)) === mal) return { id, title: name };
    }
  }
  return null;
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
  return mal ? meta && (await keep(`site ${mal}`, () => onSite(mal, meta)))?.id : id;
}

const places = new Map(); // epId -> { id, ep }
export async function episodes(id) {
  const list = await either(["site"], async () => {
    const own = await siteId(id);
    return own ? site.episodes(own) : [];
  }, async () => {
    const own = (await onSpare(id)).id;
    return keep(`spare episodes ${own}`, () => spare.episodes(own));
  }, (found) => found.length > 0);
  for (const { epId, ep } of list) places.set(epId, { id, ep });
  return list;
}

export const dubbed = (id) => either(["site"], async () => {
  const own = await siteId(id);
  return own ? site.dubbed(own) : null;
}, async () => (await onSpare(id)).dub, (count) => count !== null);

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
export const subtitleText = async (src, { referer, backup }, retry) => toVtt(await site.fetchText(src, referer, retry, backup));
