// Takes the place of the PC's mpv.mjs: the same record of what was watched, without mpv. The player is
// in phone.js.
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { malId } from "./provider.mjs";
import { ask } from "./status.mjs";

const FILE = "progress.json";
const DONE_AT = 0.8; // an episode counts as watched from this part of it on
export const progress = existsSync(FILE) ? JSON.parse(readFileSync(FILE)) : {};

export function write(file, data) {
  writeFileSync(`${file}.new`, JSON.stringify(data));
  renameSync(`${file}.new`, file);
}
export const persist = () => write(FILE, progress);
export const isPlaying = () => false; // the player covers everything that could ask

export function save(id, title, ep, time, duration) {
  const show = (progress[id] ??= { eps: {} });
  const done = Boolean(show.eps[ep]?.done) || time >= duration * DONE_AT;
  show.eps[ep] = { time: Math.floor(time), duration: Math.floor(duration), done };
  Object.assign(show, { title, last: ep, updatedAt: Date.now() });
  persist();
}
export function startOf(id, ep) {
  const saved = progress[id]?.eps[ep];
  // Watched already counts before the end, and what is left of it is not lost; a finished one starts again.
  return saved && saved.time < saved.duration - 90 ? saved.time : 0;
}

// The times the site does not have may be on AniSkip: { op, ed }, each [from, to, length of the video].
export async function missingTimes(id, ep, times) {
  const types = ["op", "ed"].filter((type) => !times[type]);
  const mal = types.length && (await malId(id));
  if (!mal) return times;
  const query = `${types.map((type) => `types[]=${type}`).join("&")}&episodeLength=0`;
  const res = await ask("aniskip", `https://api.aniskip.com/v2/skip-times/${mal}/${ep}?${query}`, { signal: AbortSignal.timeout(10000) });
  const { results = [] } = await res.json();
  const found = results.map((r) => [r.skipType, [r.interval.startTime, r.interval.endTime, r.episodeLength]]);
  return { ...Object.fromEntries(found), ...Object.fromEntries(Object.entries(times).filter(([, t]) => t)) };
}
