// What the person says of a show: that it is paused or dropped, and a score from 1 to 10. It is apart from
// the history, so pausing a show does not lose the place in it. sync.mjs shares it and mal.mjs sends it.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { progress, write } from "./mpv.mjs";
import { DATA } from "./paths.mjs";
import { knownMal } from "./videos.mjs";

// MyAnimeList id, or the provider's id without one -> { state, stateAt, stateSent, score, scoreAt, scoreSent }.
// What is taken back stays as null, with its time, so that the other devices hear of it. `Sent` is equal to `At` once
// MyAnimeList has it, so that only one device sends it.
const FILE = join(DATA, "notes.json");
export const notes = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : {};
export const saveNotes = () => write(FILE, notes);

export function note({ id, malId, state, score }) {
  const key = malId || (id && knownMal(id)) || id;
  if (!key) throw new Error("This show is not known.");
  if (state !== undefined) {
    if (!["paused", "dropped", ""].includes(state)) throw new Error("A show is paused or dropped.");
    Object.assign((notes[key] ??= {}), { state: state || null, stateAt: Date.now() });
  }
  if (score !== undefined) {
    const n = Number(score);
    if (!Number.isInteger(n) || n < 0 || n > 10) throw new Error("A score goes from 1 to 10.");
    Object.assign((notes[key] ??= {}), { score: n || null, scoreAt: Date.now() });
  }
  saveNotes();
}

// Watching a show again is enough to go on with it. app.js has the same rule.
export const stateOf = (key, updatedAt = 0) => (notes[key]?.stateAt >= updatedAt ? notes[key].state : null);

const sent = (key, part) => notes[key]?.[`${part}Sent`] === notes[key]?.[`${part}At`];
// The state goes on after a change to the history that was not watching it, like taking back a mark.
export function keepState(key) {
  const stateAt = Date.now();
  Object.assign(notes[key], { stateAt, ...(sent(key, "state") && { stateSent: stateAt }) });
  saveNotes();
}
// A show watched again and then taken out of the history must not be paused or dropped as it was before that.
export function endState(key, updatedAt) {
  if (!notes[key]?.state || stateOf(key, updatedAt)) return;
  const stateAt = Date.now();
  Object.assign(notes[key], { state: null, stateAt, stateSent: stateAt });
  saveNotes();
}
// What was said before the MyAnimeList id was known.
export function moveNote(id, malId) {
  if (!malId || !notes[id] || id === String(malId)) return;
  notes[malId] = mergeNotes({ n: notes[id] }, { n: notes[malId] ?? {} }).n;
  delete notes[id];
  saveNotes();
}

// Of each part, the last one said counts.
export function mergeNotes(a, b) {
  const all = {};
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const pick = (part) => {
      const at = `${part}At`;
      const from = (b[key]?.[at] ?? 0) > (a[key]?.[at] ?? 0) ? b[key] : a[key];
      if (!from?.[at]) return {};
      const isSent = [a[key], b[key]].some((n) => n?.[`${part}Sent`] === from[at]);
      return { [part]: from[part], [at]: from[at], ...(isSent && { [`${part}Sent`]: from[at] }) };
    };
    all[key] = { ...pick("state"), ...pick("score") };
  }
  return all;
}
