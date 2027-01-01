// The part of server.mjs the page needs, answered inside the app.
import { allTags, backdrops, browse, extras, favorite, favorites, forget, latest, library, links, mark, recommended, restore, searchShows, show, unmark } from "./library.mjs";
import { progress } from "./mpv.mjs";
import { dubbedShows } from "./provider.mjs";
import { explain, status, test } from "./status.mjs";
import { startSync, stopSync, sync, syncFirst, syncState } from "./sync.mjs";
import { episodes } from "./videos.mjs";

export { missingTimes, save, startOf } from "./mpv.mjs";
export { UA } from "./provider.mjs";
export { source, subtitleText } from "./videos.mjs";
export { pick } from "./subtitles.mjs";
export { explain };
export { renew } from "./cache.mjs";
export { syncChanges } from "./sync.mjs";

const shelf = (shows) => ({ mpv: true, canImport: false, shows, favorites });
const here = (s) => ({ ...s, reason: s.reason?.replace("This computer", "This iPhone") ?? null });
const ROUTES = {
  search: (q) => searchShows(q.q ?? "", "dub" in q),
  dubbed: (q) => dubbedShows(Number(q.page) || 1),
  episodes: (q) => episodes(q.id),
  progress: () => shelf(progress),
  library: async () => {
    await syncFirst();
    return shelf(await library());
  },
  sync: async (_, method, __, key) => {
    if (method === "POST") await (key ? startSync(key) : sync());
    if (method === "DELETE") stopSync();
    return syncState();
  },
  status: async (q, method) => (method === "POST" ? here(await test(q.key, true)) : status().filter((s) => s.key !== "github").map(here)),
  links: (q) => links(Number(q.malId), q.title),
  extras: (q) => extras(Number(q.malId)),
  recommended,
  backdrops: (q) => backdrops(Number(q.malId)),
  latest: (q) => latest(Number(q.days), "fresh" in q),
  tags: allTags,
  browse: (q, _, tags) => browse({ ...q, tags }),
  show: (q) => show({ id: q.id, malId: Number(q.malId) || null }),
  mark: (q) => mark({ ...q, done: q.done === "true" }),
  unmark,
  forget: (q) => forget(q.id),
  restore: (q) => restore(q.id),
  favorite: async (q) => {
    await favorite({ ...q, malId: Number(q.malId) || null, on: q.on === "true" });
    return favorites;
  },
  play: () => ({}), // the PC gets the next episode ready; the player here is in phone.js
  update: () => ({}), // a new version is installed from the PC
};

export default async function answer({ pathname, searchParams }, method, body) {
  try {
    const found = await ROUTES[pathname.slice(5)](Object.fromEntries(searchParams), method, searchParams.getAll("tag"), body);
    return Response.json(found ?? {});
  } catch (err) {
    tell("log", `${pathname}: ${err} ${err.stack ?? ""}`);
    const { text, service } = await explain(err);
    return new Response(text, { status: 502, headers: service ? { "X-Service": service } : {} });
  }
}
