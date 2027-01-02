// The part of server.mjs the page needs, answered inside the app.
import { allTags, backdrops, browse, extras, favorite, favorites, forget, latest, library, links, mark, recommended, restore, savedShow, searchShows, show, unmark } from "./library.mjs";
import { malState, signIn, signOut } from "./mal.mjs";
import { progress } from "./mpv.mjs";
import { note, notes } from "./notes.mjs";
import { dubbedShows } from "./provider.mjs";
import { explain, status, test } from "./status.mjs";
import { startSync, stopSync, sync, syncFirst, syncState, synced } from "./sync.mjs";
import { episodes } from "./videos.mjs";

export { planAlerts } from "./alerts.mjs";
export { missingTimes, save, startOf } from "./mpv.mjs";
export { UA } from "./provider.mjs";
export { source, subtitleText } from "./videos.mjs";
export { pick } from "./subtitles.mjs";
export { explain };
export { renew } from "./cache.mjs";
export { sync, syncChanges } from "./sync.mjs";
export { tellMal } from "./mal.mjs";

const shelf = (shows) => ({ mpv: true, canImport: false, shows, favorites, notes });
const here = (s) => ({ ...s, reason: s.reason?.replace("This computer", "This iPhone") ?? null });
const ROUTES = {
  search: (q) => searchShows(q.q ?? "", "dub" in q),
  dubbed: (q) => dubbedShows(Number(q.page) || 1),
  episodes: (q) => episodes(q.id),
  progress: async (q) => {
    if ("synced" in q) await synced;
    return shelf(progress);
  },
  library: async (q) => {
    if (!("now" in q)) await syncFirst().then(library);
    return shelf(progress);
  },
  sync: async (_, method, __, key) => {
    if (method === "POST") await (key ? startSync(key) : sync());
    if (method === "DELETE") stopSync();
    return syncState();
  },
  // POST ends the sign-in, with the address MyAnimeList opened the app by (App.swift).
  // An App.swift from before 0.14 cannot be opened that way, so its person signs in on the PC only.
  mal: async (_, method, __, address) => {
    if (!window.webkit?.messageHandlers.mal) return { on: false, url: null };
    if (method === "POST") await signIn(address);
    if (method === "DELETE") signOut();
    return malState("anichip://mal");
  },
  status: async (q, method) => (method === "POST" ? here(await test(q.key, true)) : status().filter((s) => s.key !== "github").map(here)),
  links: (q) => links(Number(q.malId), q.title),
  extras: (q) => extras(Number(q.malId)),
  recommended,
  backdrops: (q) => backdrops(Number(q.malId)),
  latest: (q) => latest(Number(q.days), "fresh" in q),
  tags: allTags,
  browse: (q, _, tags) => browse({ ...q, tags }),
  show: (q) => ("saved" in q ? savedShow : show)({ id: q.id, malId: Number(q.malId) || null }),
  mark: (q) => mark({ ...q, done: q.done === "true" }),
  unmark,
  forget: (q) => forget(q.id),
  restore: (q) => restore(q.id),
  favorite: async (q) => {
    await favorite({ ...q, malId: Number(q.malId) || null, on: q.on === "true" });
    return favorites;
  },
  note: (q) => {
    note({ ...q, malId: Number(q.malId) || null });
    planSoon(2000); // no notification for one paused or dropped
    fillSoon(2000); // nor a turn in the widget
  },
  play: () => ({}), // the PC gets the next episode ready; the player here is in phone.js
  // App.swift gets the new version of the pages. When it has to change itself, it is installed from the PC.
  update: async (q, method) => {
    if ("forget" in q) return {}; // nothing is kept for later here
    const res = await fetch(method === "POST" ? "/update/install" : "/update");
    if (!res.ok) throw new Error(await res.text());
    const { current, version, cable } = await res.json();
    if (cable) notify(`Version ${version} is out. Install it from the PC.`);
    return { current, version: cable ? null : version };
  },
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
