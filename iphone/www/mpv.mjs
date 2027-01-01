// Takes the place of the PC's mpv.mjs: the same record of what was watched, without mpv. The player is
// in phone.js.
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { malId } from "./provider.mjs";
import { ask } from "./status.mjs";

const FILE = "progress.json";
// An episode counts as watched when its ending starts, or from this part of it on when that is not known.
// `ending` is [from, to, length of the video it was measured on].
const DONE_AT = 0.9;
const doneAt = (duration, ending) =>
  (ending && ending[0] > duration / 2 && !(ending[2] && Math.abs(ending[2] - duration) > 5) ? Math.min(ending[0], duration * 0.95) : duration * DONE_AT);
export const progress = existsSync(FILE) ? JSON.parse(readFileSync(FILE)) : {};

export function write(file, data) {
  writeFileSync(`${file}.new`, JSON.stringify(data));
  renameSync(`${file}.new`, file);
}
export const persist = () => write(FILE, progress);
export const isPlaying = () => false; // the player covers everything that could ask

export function save(id, title, ep, time, duration, ending) {
  const show = (progress[id] ??= { eps: {} });
  const done = Boolean(show.eps[ep]?.done) || time >= doneAt(duration, ending);
  show.eps[ep] = { time: Math.floor(time), duration: Math.floor(duration), done };
  Object.assign(show, { title, last: ep, updatedAt: Date.now() });
  persist();
}
export function startOf(id, ep) {
  const saved = progress[id]?.eps[ep];
  return saved && !(saved.done && saved.time >= saved.duration * DONE_AT) ? saved.time : 0; // one seen to the end starts again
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
