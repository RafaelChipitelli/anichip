// What to continue watching: details of each show from AniList, and the import from
// MyAnimeList and the ani-cli history.
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { REFRESH, keep, peek, put } from "./cache.mjs";
import { isPlaying, persist, progress, write } from "./mpv.mjs";
import { endState, keepState, moveNote, stateOf } from "./notes.mjs";
import { DATA } from "./paths.mjs";
import { ask, failure, isDown } from "./status.mjs";
import { dubbed, episodes, find, knownMal, malId, onSite, savedEpisodes, search } from "./videos.mjs";

const CONFIG = join(DATA, "config.json");
const HISTORY = join(homedir(), ".local", "state", "ani-cli", "ani-hsts");
export const canImport = () => existsSync(CONFIG) || existsSync(HISTORY);
const WATCHING = 1; // MyAnimeList status codes
const COMPLETED = 2;
const DROPPED = 4;

const FIELDS = `idMal format title { english romaji } synonyms coverImage { extraLarge color } genres bannerImage episodes duration status
  description averageScore season seasonYear startDate { year month day } studios(isMain: true) { nodes { name } }
  nextAiringEpisode { episode airingAt }`;

async function anilistData(query, variables) {
  const res = await ask("anilist", "https://graphql.anilist.co", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  if (res.status === 429) throw failure("anilist", new Error("AniList is busy. Try again in a minute."), 429);
  if (!res.ok) throw new Error(`AniList answered HTTP ${res.status}`);
  return (await res.json()).data;
}
const anilist = async (query, variables) => (await anilistData(query, variables)).Page.media;

// Episodes already out; null when AniList does not know.
function released(m) {
  if (m.nextAiringEpisode) return m.nextAiringEpisode.episode - 1;
  return { FINISHED: m.episodes, NOT_YET_RELEASED: 0 }[m.status] ?? null;
}

const toMeta = (m) => ({
  title: m.title.english ?? m.title.romaji,
  romaji: m.title.romaji,
  movie: m.format === "MOVIE",
  synonyms: m.synonyms,
  cover: m.coverImage.extraLarge,
  color: m.coverImage.color, // the main one of the cover
  genres: m.genres.filter((g) => g !== "Hentai"),
  banner: m.bannerImage,
  out: released(m),
  total: m.episodes,
  minutes: m.duration, // of an episode
  next: m.nextAiringEpisode,
  start: m.startDate,
  season: m.season && m.seasonYear ? { year: m.seasonYear, season: m.season.toLowerCase() } : null,
  studio: m.studios.nodes[0]?.name ?? null,
  score: m.averageScore,
  synopsis: m.description,
});

// Returns a Map of MAL id -> meta.
async function details(malIds) {
  const found = new Map();
  for (let page = 1; (page - 1) * 50 < malIds.length; page++) {
    const media = await anilist(
      `query ($ids: [Int], $page: Int) { Page(page: $page, perPage: 50) { media(idMal_in: $ids, type: ANIME) { ${FIELDS} } } }`,
      { ids: malIds, page },
    );
    for (const m of media) found.set(m.idMal, toMeta(m));
  }
  return found;
}

// Every genre and tag of AniList, adult ones aside. The two are separate lists there.
const tagLists = () => keep("tags", async () => {
  const data = await anilistData("{ GenreCollection MediaTagCollection { name isAdult } }");
  return {
    genres: data.GenreCollection.filter((g) => g !== "Hentai"),
    tags: data.MediaTagCollection.filter((t) => !t.isAdult).map((t) => t.name),
  };
});
export async function allTags() {
  const { genres, tags } = await tagLists();
  return [...genres, ...tags].sort((a, b) => a.localeCompare(b));
}

// Shows matching every filter, the most popular first, 50 a page. All filters are optional.
//   trending: order by how much people are watching and talking about it these days instead
//   year: 1940 and on; season: "winter", "spring", "summer" or "fall"
//   upcoming: only what has not premiered yet; tags: a show must have all of them
export async function browse({ year, season, upcoming, trending, tags = [], page = 1 }) {
  const lists = tags.length ? await tagLists() : null;
  const unknown = tags.filter((t) => !lists.genres.includes(t) && !lists.tags.includes(t));
  if (unknown.length) throw new Error(`Unknown tag: ${unknown.join(", ")}`);
  const genres = tags.filter((t) => lists.genres.includes(t));
  const others = tags.filter((t) => !lists.genres.includes(t));
  // AniList reads a null filter as "equal to nothing", so only the used ones go in the query.
  const filters = [
    year && `seasonYear: ${Number(year)}`,
    ["winter", "spring", "summer", "fall"].includes(season) && `season: ${season.toUpperCase()}`,
    upcoming && "status: NOT_YET_RELEASED",
    genres.length && `genre_in: ${JSON.stringify(genres)}`,
    // People vote how well a tag fits; under half it is a passing detail of the show.
    others.length && `tag_in: ${JSON.stringify(others)}, minimumTagRank: 50`,
  ].filter(Boolean).join(", ");
  const sort = trending ? "TRENDING_DESC" : "POPULARITY_DESC";
  return keep(`browse ${sort} ${filters} ${page}`, async () => {
    const { Page } = await anilistData(`{ Page(page: ${Number(page)}, perPage: 50) { pageInfo { hasNextPage }
      media(type: ANIME, isAdult: false, format_in: [TV, ONA, MOVIE], sort: ${sort}, ${filters}) { ${FIELDS} } } }`);
    const shows = Page.media.filter((m) => m.idMal).map((m) => ({ malId: m.idMal, meta: toMeta(m) }));
    for (const s of shows) put(s.malId, s.meta);
    return { shows, more: Page.pageInfo.hasNextPage };
  });
}

// Shows with an episode out in the last `days`, the most popular first. Each show comes once:
// { malId, meta, episode, airedAt } of its newest episode, and the count it had in that time.
// With `fresh` it waits for the newest list instead of giving the saved one.
export const latest = (days, fresh = false) => keep(`latest ${days}`, async () => {
  const now = Math.floor(Date.now() / 1000);
  const page = (n) => `p${n}: Page(page: ${n}, perPage: 50) { pageInfo { hasNextPage }
    airingSchedules(airingAt_greater: ${now - days * 86400}, airingAt_lesser: ${now}, sort: TIME_DESC) {
      episode airingAt media { isAdult popularity ${FIELDS} } } }`;
  const shows = new Map();
  // AniList allows 30 pages a minute, so ask at once only for about what the period needs.
  let size = { 1: 1, 7: 3, 30: 9 }[days];
  for (let first = 1, more = true; more; first += size, size = 2) {
    const numbers = Array.from({ length: size }, (_, i) => first + i);
    const pages = Object.values(await anilistData(`{ ${numbers.map(page).join(" ")} }`));
    for (const { episode, airingAt, media } of pages.flatMap((p) => p.airingSchedules)) {
      if (!media.idMal || media.isAdult) continue;
      const s = shows.get(media.idMal);
      if (!s) shows.set(media.idMal, { malId: media.idMal, meta: toMeta(media), episode, airedAt: airingAt, count: 1, popularity: media.popularity });
      else {
        s.count++;
        if (airingAt === s.airedAt) s.episode = Math.max(s.episode, episode); // a whole season at once
      }
    }
    more = pages.at(-1).pageInfo.hasNextPage;
  }
  for (const s of shows.values()) put(s.malId, s.meta);
  return [...shows.values()].sort((a, b) => b.popularity - a.popularity).slice(0, 100);
}, days === 30 ? 6 * 60 * 60 * 1000 : REFRESH, fresh);

// Fetches what the tabs open with before anyone asks. Only what got old is really fetched.
export async function warm() {
  const now = new Date();
  const season = ["winter", "spring", "summer", "fall"][Math.floor(now.getMonth() / 3)];
  const lists = [() => latest(1), () => latest(7), () => browse({ trending: true }),
    () => browse({ year: now.getFullYear(), season }), allTags, () => latest(30)];
  for (const load of lists) await load().catch((err) => console.error(`warm: ${err.message}`));
}

// Search by any name of a show. The provider knows the English and the romanized names; AniList
// adds the original ones (Japanese, Chinese, Korean) and other spellings. Returns provider results
// ({ id, title, ... }) and, for shows only AniList matched, { malId, meta }.
const plain = (text) => (text ?? "").toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
// Same show, other spelling: "Da Wang Rao Ming 2nd Season" and "Dawang Raoming 2".
const loose = (text) => plain(text).replace(/\bseason (\d+)\b|\b(\d+)(?:st|nd|rd|th) season\b/g, "$1$2").replace(/ /g, "");
// With `dub`, only the shows with an English dub.
export async function searchShows(query, dub = false) {
  const byName = keep(`search ${plain(query)}`, async () => {
    const media = await anilist(
      `query ($q: String) { Page(perPage: 20) { media(search: $q, type: ANIME, isAdult: false, sort: SEARCH_MATCH) { ${FIELDS} } } }`,
      { q: query },
    );
    return media.filter((m) => m.idMal).map((m) => ({ malId: m.idMal, meta: toMeta(m) }));
  }).catch((err) => {
    console.error(err.message);
    return [];
  });
  // Without the site AniList still finds shows, and the backup may have them.
  let failed = null;
  const bySite = !dub && isDown("site") ? [] : search(query, dub).catch((err) => { failed = err; return []; });
  const [found, named] = await Promise.all([bySite, byName]);
  if (failed && (dub || !named.length)) throw failed;
  for (const s of named) put(s.malId, s.meta);

  const words = plain(query).split(" ");
  const fits = (r) => [r.title, r.romaji].some((t) => words.every((w) => plain(t).includes(w)));
  const match = (s, list) => {
    const names = [s.meta.title, s.meta.romaji, ...s.meta.synonyms].map(loose);
    return list.find((r) => names.includes(loose(r.title)) || (r.romaji && names.includes(loose(r.romaji))));
  };
  // Only the provider knows what is dubbed, so the first ones it did not find get a search by title.
  const merged = await Promise.all(named.map(async (s, i) => match(s, found)
    ?? (dub ? i < 4 && match(s, await search(s.meta.title, true).catch(() => [])) : s)));
  // The provider answers something even when nothing fits, so its loose results go last.
  const seen = new Set();
  return [...found.filter(fits), ...merged, ...found].filter((r) => r && !seen.has(r.id ?? r) && seen.add(r.id ?? r));
}

// One show, by its provider id or its MAL id: { id, title, malId, meta, episodes, dub }, where dub is
// how many episodes have an English dub.
// The provider id is null when the show is not out yet or the provider does not have it.
export async function show(asked) {
  let { id, title, mal } = known(asked);
  // With the id known, the episodes need not wait for the details. An error counts only at the end.
  const begun = id && parts(id);
  if (begun) begun.catch(() => {});
  mal ??= await malId(id);
  const meta = mal
    ? await keep(mal, async () => (await details([mal])).get(mal) ?? null).catch((err) => {
        console.error(err.message);
        return progress[id]?.meta ?? null;
      })
    : null;
  const first = id;
  ({ id, title } = known({ id, malId: mal }));
  if (!id && meta && meta.out !== 0) {
    const found = await find(mal, meta);
    if (found) ({ id, title } = found);
  }
  const saved = !asked.id && !progress[id] && peek(`site ${mal}`)?.id === id;
  let [list, dub] = !id ? [[], null] : await (id === first ? begun : parts(id));
  if (saved && !peek(`site ${mal}`)) { // episodes() found out that the site has it under another id now
    const found = meta && (await find(mal, meta));
    if (found) {
      ({ id, title } = found);
      [list, dub] = await parts(id);
    }
  }
  return { id, title, malId: mal, meta, episodes: list, dub };
}
const parts = (id) => Promise.all([episodes(id), dubbed(id).catch(() => null)]);

// What is saved of show(), at once, to show while that asks the sites. Episodes are null when not saved.
export function savedShow(asked) {
  const { id, title, mal } = known(asked);
  const meta = (mal && peek(mal)) ?? progress[id]?.meta ?? null;
  const { list, dub } = id ? savedEpisodes(id) : { list: meta?.out === 0 ? [] : null, dub: null };
  return { id, title, malId: mal, meta, episodes: list, dub };
}
function known({ id = null, malId: mal = null }) {
  mal ??= knownMal(id);
  // The history may have it under another id: of the site, or of the backup.
  const [other] = (mal && !progress[id] && Object.entries(progress).find(([key, s]) => s.malId === mal || key === `mal-${mal}`)) || [];
  id = other ?? id;
  const place = mal && peek(`site ${mal}`);
  id ??= place?.id ?? null;
  return { id, title: progress[id]?.title ?? (place?.id === id ? place?.title : null) ?? null, mal };
}

async function aniZip(mal) {
  const res = await ask("anizip", `https://api.ani.zip/mappings?mal_id=${mal}`);
  if (res.status === 404) return {};
  if (!res.ok) throw new Error(`ani.zip answered HTTP ${res.status}`);
  return res.json();
}

// The page of a show on other sites. Without its id there, a search for it.
export async function links(mal, title) {
  const { mappings: m = {} } = await keep(`mappings ${mal}`, async () => ({ mappings: (await aniZip(mal)).mappings ?? {} }), 24 * 60 * 60 * 1000).catch(() => ({}));
  const q = encodeURIComponent(title);
  return {
    anilist: m.anilist_id ? `https://anilist.co/anime/${m.anilist_id}` : `https://anilist.co/search/anime?search=${q}`,
    livechart: m.livechart_id ? `https://www.livechart.me/anime/${m.livechart_id}` : `https://www.livechart.me/search?q=${q}`,
    kitsu: m.kitsu_id ? `https://kitsu.app/anime/${m.kitsu_id}` : `https://kitsu.app/anime?text=${q}`,
  };
}

// Promotional art made to be a background, 1280 pixels wide or more: the best liked ones on the
// page TheTVDB has for the series, or the single one ani.zip knows. New shows may have only one.
// The saved ones do however old they are, as the top of the home waits for them.
export async function backdrops(mal) {
  const old = peek(`backdrops ${mal}`);
  const found = findBackdrops(mal);
  return old ?? found;
}
const findBackdrops = (mal) => keep(`backdrops ${mal}`, async () => {
  const { mappings, images = [] } = await aniZip(mal);
  const known = images.filter((i) => i.coverType === "Fanart").map((i) => i.url);
  if (!mappings?.thetvdb_id) return known;
  try {
    const res = await fetch(`https://thetvdb.com/dereferrer/series/${mappings.thetvdb_id}`, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`TheTVDB answered HTTP ${res.status}`);
    const found = (await res.text()).match(/https:\/\/artworks\.thetvdb\.com\/banners\/[\w/.-]*(?:backgrounds|fanart)\/[\w/.-]+\.(?:jpg|png)/g) ?? [];
    return [...new Set([...known, ...found.filter((url) => !/_t\.\w+$/.test(url))])].slice(0, 6); // _t: small copies
  } catch (err) {
    console.error(`backdrops of ${mal}: ${err.message}`);
    return known;
  }
}, 24 * 60 * 60 * 1000);

// What the show page adds once it is open: a picture, the title and the date of each episode, from ani.zip,
// and the shows AniList users recommend to who liked this one. Either may come back empty.
export async function extras(mal) {
  const orEmpty = (empty) => (err) => {
    console.error(`extras of ${mal}: ${err.message}`);
    return empty;
  };
  const about = keep(`episodes ${mal}`, async () => {
    const list = Object.entries((await aniZip(mal)).episodes ?? {});
    const found = Object.fromEntries(list.map(([ep, e]) => [ep, {
      image: e.image ?? null, title: e.title?.en?.replaceAll("`", "'") ?? null, date: e.airdate || e.airDate || null }]));
    if (!Object.values(found).some((e) => e.date)) {
      const dates = await airDates(mal).catch(orEmpty({}));
      for (const [ep, date] of Object.entries(dates)) found[ep] = { ...found[ep], date };
    }
    return found;
  });
  return { episodes: await about.catch(orEmpty({})), similar: await similar(mal).catch(orEmpty([])) };
}

// { episode: "2026-10-06" }. The days are Japan's, as in ani.zip.
const airDates = async (mal) => Object.fromEntries(Object.entries(await airTimes(mal))
  .map(([ep, at]) => [ep, new Date((at + 9 * 3600) * 1000).toISOString().slice(0, 10)]));
// { episode: the second it went on air } by AniList's calendar, which starts around 2016.
export async function airTimes(mal) {
  const times = {};
  for (let page = 1, more = true; more && page <= 4; page++) {
    const [media] = await anilist(
      `query ($ids: [Int], $page: Int) { Page { media(idMal_in: $ids, type: ANIME) {
        airingSchedule(page: $page, perPage: 50) { pageInfo { hasNextPage } nodes { episode airingAt } } } } }`,
      { ids: [mal], page },
    );
    for (const { episode, airingAt } of media?.airingSchedule.nodes ?? []) {
      times[episode] = airingAt;
    }
    more = media?.airingSchedule.pageInfo.hasNextPage;
  }
  return times;
}

const similar = (mal) => keep(`similar ${mal}`, async () => {
  const [media] = await anilist(
    `query ($ids: [Int]) { Page { media(idMal_in: $ids, type: ANIME) { genres recommendations(sort: RATING_DESC, perPage: 25) {
      nodes { rating mediaRecommendation { type isAdult ${FIELDS} } } } } } }`,
    { ids: [mal] },
  );
  const shows = (media?.recommendations.nodes ?? [])
    .filter(({ rating, mediaRecommendation: m }) => rating > 0 && m?.idMal && m.type === "ANIME" && !m.isAdult)
    .slice(0, 12)
    .map(({ mediaRecommendation: m }) => ({ malId: m.idMal, meta: toMeta(m) }));
  for (const s of shows) put(s.malId, s.meta);
  if (shows.length || !media?.genres.length) return shows;
  // Nobody recommends anything for a show that is not out yet: the popular ones of its genres.
  const alike = await browse({ tags: media.genres.filter((g) => g !== "Hentai").slice(0, 3) });
  return alike.shows.filter((s) => s.malId !== mal).slice(0, 12);
});

// Up to three shows like the last ones watched, none of them already in the list:
// [{ malId, meta, because }], with the show { title, meta } that each came from. They change every day.
export async function recommended() {
  const mine = Object.values(progress).filter((s) => s.malId).sort((a, b) => b.updatedAt - a.updatedAt);
  const liked = mine.filter((s) => stateOf(s.malId, s.updatedAt) !== "dropped");
  const sources = await Promise.all(liked.slice(0, 5).map(async ({ malId: mal, title, meta }) => {
    const shows = await similar(mal).catch((err) => { console.error(`similar to ${mal}: ${err.message}`); return []; });
    return { title, romaji: meta?.romaji, shows };
  }));
  const taken = mine.map((s) => ({ malId: s.malId, titles: [s.title, s.meta?.title].filter(Boolean) }));
  const isNew = ({ malId: mal, meta }) => meta.out !== 0 && !taken.some((t) => t.malId === mal
    || t.titles.some((name) => name.startsWith(meta.title) || meta.title.startsWith(name))); // another season
  const day = Math.floor(Date.now() / 86400000);
  const found = [];
  for (let round = 0; round < 3; round++) {
    for (const { title, romaji, shows } of sources) {
      const best = shows.filter(isNew).slice(0, 6);
      if (!best.length || found.length === 3) continue;
      const s = best[day % best.length];
      found.push({ ...s, because: { title, meta: { romaji } } });
      taken.push({ malId: s.malId, titles: [s.meta.title] });
    }
  }
  return found;
}

// Marks episodes as watched up to and including `ep`, or, with done false, takes the mark off
// `ep` and everything after it.
let unmarked = null; // the last show marked, as it was before
export async function mark({ id, title, ep, done }) {
  const list = (await episodes(id)).map((e) => e.ep);
  const at = list.indexOf(ep);
  if (at < 0) throw new Error(`Episode ${ep} not found.`);
  const eps = progress[id]?.eps ?? {};
  const key = progress[id]?.malId ?? id;
  const held = stateOf(key, progress[id]?.updatedAt) && key; // it is paused or dropped
  unmarked = { id, show: structuredClone(progress[id]), held };
  if (done) {
    for (const e of list.slice(0, at + 1)) eps[e] = { time: 0, duration: 0, ...eps[e], done: true };
  } else {
    for (const e of list.slice(at)) delete eps[e];
  }
  const last = done ? ep : (list.slice(0, at).findLast((e) => eps[e]) ?? null);
  if (last === null) delete progress[id];
  else progress[id] = { ...progress[id], title, eps, last, updatedAt: Date.now() };
  if (held && !done) keepState(held);
  persist();
}

// Takes back the last mark.
export function unmark() {
  if (!unmarked) return;
  const { id, show, held } = unmarked;
  if (show) progress[id] = { ...show, updatedAt: Date.now() };
  else delete progress[id];
  if (held) keepState(held);
  unmarked = null;
  persist();
}

// Takes a show out of the history. The last ones can be put back, until the server stops.
const forgotten = {};
export function forget(id) {
  if (isPlaying(id)) throw new Error("This show is playing. Close the video first.");
  if (!progress[id]) return;
  endState(progress[id].malId ?? id, progress[id].updatedAt);
  forgotten[id] = progress[id];
  delete progress[id];
  persist();
}
export function restore(id) {
  if (progress[id] || !forgotten[id]) return;
  progress[id] = forgotten[id];
  persist();
}

// The favorites, the last added on top: [{ malId, id, title, meta }]. A cover knows its show by the MAL
// id or by the provider's, so both are kept when there are both.
const FAVORITES = join(DATA, "favorites.json");
export const favorites = existsSync(FAVORITES) ? JSON.parse(readFileSync(FAVORITES, "utf8")) : [];
export const saveFavorites = () => write(FAVORITES, favorites);
export async function favorite({ id = null, malId: mal = null, title, on }) {
  const find = () => favorites.findIndex((f) => (mal && f.malId === mal) || (id && f.id === id));
  if (on) {
    mal ??= progress[id]?.malId ?? (await malId(id));
    const meta = mal ? await keep(mal, async () => (await details([mal])).get(mal) ?? null) : null;
    if (find() >= 0) return;
    id ??= Object.entries(progress).find(([, s]) => s.malId === mal)?.[0] ?? null;
    const added = { malId: mal, id, title: meta?.title ?? title, meta };
    favorites.unshift(added);
    if (!id && meta && meta.out !== 0) { // takes some searches, so nobody waits for it
      onSite(mal, meta).then((found) => {
        if (!found) return;
        added.id = found.id;
        write(FAVORITES, favorites);
      }).catch((err) => console.error(`favorite ${mal}: ${err.message}`));
    }
  } else if (find() >= 0) {
    favorites.splice(find(), 1);
  }
  write(FAVORITES, favorites);
}

// The saved shows with fresh details. When AniList is down the last known ones are used.
let refreshedAt = 0;
let refreshing = null;
const refreshOnce = () => (refreshing ??= refresh().finally(() => { refreshing = null; }));
export async function library() {
  const begun = refreshing;
  await refreshOnce();
  if (begun) await refreshOnce(); // a sync may have brought shows after that one began
  return progress;
}
async function refresh() {
  const shows = Object.entries(progress);
  const missing = shows.filter(([, s]) => s.malId === undefined);
  // Shows that came from another device have no details yet.
  const bare = [...shows.map(([, s]) => s), ...favorites].some((s) => s.malId && s.meta === undefined);
  await Promise.all(missing.map(async ([id, s]) => {
    try { s.malId = await malId(id); } catch (err) { console.error(`${id}: ${err.message}`); }
  }));
  for (const [id, s] of shows) moveNote(id, s.malId);
  const ids = [...new Set([...shows.map(([, s]) => s.malId), ...favorites.map((f) => f.malId)])].filter(Boolean);
  if (ids.length && (missing.length || bare || Date.now() - refreshedAt > REFRESH)) {
    try {
      const found = await details(ids);
      for (const [id] of shows) { // as they are now: a sync may have replaced some meanwhile
        const s = progress[id];
        if (ids.includes(s?.malId)) s.meta = found.get(s.malId) ?? s.meta ?? null;
      }
      for (const f of favorites) if (ids.includes(f.malId)) f.meta = found.get(f.malId) ?? f.meta ?? null;
      refreshedAt = Date.now();
      persist();
      if (favorites.length) write(FAVORITES, favorites);
    } catch (err) {
      console.error(err.message);
    }
  }
}

async function malList(user) {
  const list = [];
  for (;;) {
    const res = await fetch(`https://myanimelist.net/animelist/${encodeURIComponent(user)}/load.json?status=7&offset=${list.length}`, {
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`MyAnimeList answered HTTP ${res.status}`);
    const page = await res.json();
    list.push(...page);
    if (page.length < 300) return list;
  }
}

function aniCliHistory() {
  if (!existsSync(HISTORY)) return [];
  return readFileSync(HISTORY, "utf8").split(/\r?\n/).filter(Boolean).map((line) => {
    const [ep, id, title] = line.split("\t");
    return { id, title, ep: Number(ep) };
  });
}

// The provider renumbers its shows now and then, which leaves old history entries pointing at
// nothing. Those are looked up again by their exact title; null when that fails too.
async function resolveEntry(h) {
  const id = await malId(h.id);
  if (id) return { ...h, malId: id };
  const same = (await search(h.title)).find((r) => r.title.toLowerCase() === h.title.toLowerCase());
  const found = same && (await malId(same.id));
  return found ? { ...h, id: same.id, malId: found } : null;
}

// Everything the import can offer. Nothing is saved until the person confirms.
//   shows: from the MAL "Watching" list, or past episode 1 in ani-cli
//   opened: only episode 1 opened in ani-cli, which includes downloads made for other uses
//   missing: titles on the MAL list that the provider does not seem to have
export async function importOptions() {
  const user = existsSync(CONFIG) ? JSON.parse(readFileSync(CONFIG, "utf8")).malUser : null;
  const [mal, history] = await Promise.all([user ? malList(user) : [], aniCliHistory()]);
  const status = new Map(mal.map((m) => [m.anime_id, m.status]));
  const fresh = history.filter((h) => !progress[h.id]);
  const resolved = await Promise.all(fresh.filter((h) => h.ep > 1).map(resolveEntry));
  const started = resolved.filter((h) => h && !progress[h.id]);
  const watching = mal.filter((m) => m.status === WATCHING && !Object.values(progress).some((s) => s.malId === m.anime_id));
  const metas = await details([...new Set([...started.map((h) => h.malId), ...watching.map((m) => m.anime_id)])].filter(Boolean));

  const shows = started
    .filter((h) => ![COMPLETED, DROPPED].includes(status.get(h.malId)))
    .map((h) => ({ id: h.id, title: h.title, malId: h.malId, aniCli: h.ep, mal: null }));
  const missing = [];
  await Promise.all(watching.map(async (m) => {
    let show = shows.find((s) => s.malId === m.anime_id);
    if (!show) {
      const meta = metas.get(m.anime_id);
      const r = meta && (await onSite(m.anime_id, meta));
      if (!r) return missing.push(meta?.title ?? String(m.anime_title));
      show = { ...r, malId: m.anime_id, aniCli: history.find((h) => h.id === r.id)?.ep ?? null };
      shows.push(show);
    }
    show.mal = m.num_watched_episodes;
  }));
  for (const s of shows) {
    s.meta = metas.get(s.malId) ?? null;
    // ani-cli notes an episode when it opens, so only the ones before it count as watched.
    s.watched = Math.max(s.mal ?? 0, (s.aniCli ?? 1) - 1);
  }
  const listed = new Set(shows.map((s) => s.id));
  return {
    user,
    shows: shows.filter((s) => !s.meta?.out || s.watched < s.meta.out || s.meta.next),
    opened: fresh.filter((h) => h.ep === 1 && !listed.has(h.id)).map(({ id, title }) => ({ id, title })),
    missing,
  };
}

// items: [{ id, title, watched }], first one shown first. Shows already saved are left alone.
// Returns the titles that have no episodes on the provider anymore, which are not saved.
export async function importShows(items) {
  const now = Date.now();
  const gone = [];
  await Promise.all(items.map(async ({ id, title, watched }, i) => {
    if (progress[id]) return;
    const list = await episodes(id);
    if (!list.length) return gone.push(title);
    const seen = list.filter((e) => Number(e.ep) <= watched);
    const eps = Object.fromEntries(seen.map((e) => [e.ep, { time: 0, duration: 0, done: true }]));
    progress[id] = { title, eps, last: seen.at(-1)?.ep ?? null, updatedAt: now - i };
  }));
  persist();
  return gone;
}
