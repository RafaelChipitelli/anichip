// Keeps the history, the favorites and the notes (notes.mjs) the same on every device of one person, in a private repository
// of theirs on GitHub: the file history.json of <user>/anichip-history. Off until a key is given.
//
// Each device remembers how things were when it last synced (the base). What differs from it here was
// changed here, what differs from it there was changed by another device, and both are kept.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { favorites, saveFavorites } from "./library.mjs";
import { malClient, useClient } from "./mal.mjs";
import { persist, progress, write } from "./mpv.mjs";
import { mergeNotes, notes, saveNotes } from "./notes.mjs";
import { DATA } from "./paths.mjs";

const FILE = join(DATA, "sync.json"); // { key, repo, base }
const API = "https://api.github.com";
const EMPTY = { shows: {}, favorites: [] };
let link = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : {};
let state = { at: null, error: null };
export const syncState = () => ({ on: Boolean(link.key), repo: link.repo ?? null, ...state });

// The order of the keys does not count: each device met the shows in its own order.
const sorted = (_, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v);
const same = (a, b) => JSON.stringify(a, sorted) === JSON.stringify(b, sorted);
const keyOf = (f) => String(f.malId ?? f.id);

// What is shared. The details of the shows are left out: each device gets them from AniList.
const mine = () => ({
  shows: Object.fromEntries(Object.entries(progress).map(([id, { title, malId = null, last, updatedAt, eps }]) => [id,
    { title, malId, last, updatedAt, eps: Object.fromEntries(Object.entries(eps).map(([ep, { time, duration, done }]) => [ep, { time, duration, done: Boolean(done) }])) }])),
  favorites: favorites.map(({ malId = null, id = null, title }) => ({ malId, id, title })),
  ...(Object.keys(notes).length && { notes: { ...notes } }),
  ...(malClient() && { malClient: malClient() }), // see mal.mjs
});

// One value as it was, as it is here and as it is there. `both` settles a change on the two sides.
function settle(was, here, there, both) {
  if (same(here, there) || same(there, was)) return here;
  if (same(here, was)) return there;
  return here && there ? both(here, there) : here ?? there; // changed on one side and deleted on the other: stays
}
export function merge(base, here, there) {
  const shows = {};
  for (const id of new Set([...Object.keys(there.shows), ...Object.keys(here.shows)])) {
    const was = base.shows[id];
    const merged = settle(was, here.shows[id], there.shows[id], (a, b) => {
      const [newer, older] = a.updatedAt >= b.updatedAt ? [a, b] : [b, a];
      const eps = {};
      for (const ep of new Set([...Object.keys(older.eps), ...Object.keys(newer.eps)])) {
        const found = settle(was?.eps[ep], newer.eps[ep], older.eps[ep], (n, o) => ({ ...n, done: n.done || o.done }));
        if (found) eps[ep] = found;
      }
      return { ...newer, malId: newer.malId ?? older.malId, eps };
    });
    if (merged) shows[id] = merged;
  }
  const has = (list, f) => list.some((x) => keyOf(x) === keyOf(f));
  const list = settle(base.favorites, here.favorites, there.favorites, (a, b) => [
    ...b.filter((f) => !has(a, f) && !has(base.favorites, f)),
    ...a.filter((f) => has(b, f) || !has(base.favorites, f)),
  ]);
  const client = settle(base.malClient, here.malClient, there.malClient, (a) => a) ?? here.malClient ?? there.malClient; // versions before 0.14 drop it
  const said = mergeNotes(here.notes ?? {}, there.notes ?? {});
  return { shows, favorites: list, ...(Object.keys(said).length && { notes: said }), ...(client && { malClient: client }) };
}

// Puts the merged history in the objects the rest of anichip uses.
function apply(all) {
  const before = mine();
  if (same(before, all)) return;
  for (const id of Object.keys(progress)) if (!all.shows[id]) delete progress[id];
  for (const [id, show] of Object.entries(all.shows)) {
    if (same(before.shows[id], show)) continue;
    const { malId, ...rest } = structuredClone(show);
    progress[id] = { ...progress[id], ...rest, ...(malId && { malId }) };
  }
  persist();
  Object.assign(notes, structuredClone(all.notes ?? {}));
  saveNotes();
  if (all.malClient && all.malClient !== malClient()) useClient(all.malClient);
  const old = new Map(favorites.map((f) => [keyOf(f), f]));
  favorites.splice(0, favorites.length, ...all.favorites.map((f) => old.get(keyOf(f)) ?? { ...f }));
  saveFavorites();
}

async function github(key, path, options = {}) {
  const res = await fetch(`${API}${path}`, { ...options, signal: AbortSignal.timeout(20000),
    headers: { Authorization: `Bearer ${key}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" } });
  if (res.status === 401) throw new Error("GitHub does not accept this key. It may have expired: make a new one.");
  return res;
}
const toBase64 = (text) => btoa(Array.from(new TextEncoder().encode(text), (b) => String.fromCharCode(b)).join(""));
const fromBase64 = (text) => new TextDecoder().decode(Uint8Array.from(atob(text.replace(/\s/g, "")), (c) => c.charCodeAt(0)));

async function exchange() {
  const { key, repo } = link;
  const path = `/repos/${repo}/contents/history.json`;
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await github(key, path);
    if (!res.ok && res.status !== 404) throw new Error(`GitHub answered HTTP ${res.status}.`);
    const file = res.ok ? await res.json() : null;
    const there = file ? JSON.parse(fromBase64(file.content)) : EMPTY;
    if (link.key !== key) return; // turned off meanwhile
    const all = merge(link.base ?? EMPTY, mine(), there);
    if (!same(all, there)) {
      const sent = await github(key, path, { method: "PUT",
        body: JSON.stringify({ message: "Update the history", content: toBase64(JSON.stringify(all)), ...(file && { sha: file.sha }) }) });
      if ([409, 422].includes(sent.status)) continue; // another device wrote first: join with what it wrote
      if ([403, 404].includes(sent.status)) throw new Error("This key cannot write in the repository. It needs Contents: Read and write.");
      if (!sent.ok) throw new Error(`GitHub answered HTTP ${sent.status}.`);
    }
    // An episode may have gone on while that was sent, so what is here now is joined again.
    if (link.key !== key) return;
    apply(merge(link.base ?? EMPTY, mine(), all));
    link.base = all;
    write(FILE, link);
    return;
  }
  throw new Error("The other device is writing too. It will be tried again.");
}

let running = null;
// Brings what the other devices did and sends what was done here. Never throws: see syncState().
export function sync() {
  if (!link.key) return Promise.resolve();
  running ??= exchange().then(() => { state = { at: Date.now(), error: null }; }, (err) => {
    const offline = err.name === "TimeoutError" || err instanceof TypeError;
    console.error(`sync: ${err.message}`);
    state = { ...state, error: offline ? "GitHub did not answer. It will be tried again." : err.message };
  }).finally(() => { running = null; });
  return running;
}
// Before showing the history: waits a little for the other devices, and not at all right after a sync.
// `synced` is that wait, for who must not go on from an old place.
let asked = 0;
export let synced = Promise.resolve();
export function syncFirst() {
  if (!link.key) return Promise.resolve();
  if (Date.now() - asked < 15000) return synced;
  asked = Date.now();
  return (synced = Promise.race([sync(), new Promise((resolve) => setTimeout(resolve, 3000))]));
}
// Now and then, when something changed here.
export const syncChanges = () => (link.key && !same(mine(), link.base) ? sync() : Promise.resolve());

export async function startSync(text) {
  const key = text.trim();
  if (!/^[\w-]{20,}$/.test(key)) throw new Error("This does not look like a key of GitHub.");
  const user = await github(key, "/user");
  if (!user.ok) throw new Error(`GitHub answered HTTP ${user.status}.`);
  const repo = `${(await user.json()).login}/anichip-history`;
  const found = await github(key, `/repos/${repo}`);
  if (!found.ok) throw new Error(`This key does not open the repository ${repo}.`);
  if (!(await found.json()).private) throw new Error(`The repository ${repo} is public. Make it private first.`);
  link = { key, repo, base: null };
  state = { at: null, error: null };
  await sync();
  if (state.error) {
    const { error } = state;
    link = {};
    throw new Error(error);
  }
}
export function stopSync() {
  link = {};
  state = { at: null, error: null };
  write(FILE, link);
}
