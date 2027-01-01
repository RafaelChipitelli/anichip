// What other sites answered, saved in .data/cache.json. A page shows the saved answer at once
// and a newer one is fetched behind it ("stale-while-revalidate"), so their limits rarely show.
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DATA } from "./paths.mjs";

const FILE = join(DATA, "cache.json");
const DAY = 24 * 60 * 60 * 1000;
export const REFRESH = 30 * 60 * 1000; // airing shows change during the day

let saved = [];
try {
  if (existsSync(FILE)) saved = JSON.parse(readFileSync(FILE, "utf8"));
} catch (err) {
  console.error(`cache.json: ${err.message}`); // only copies: start again without them
}
const kept = new Map(saved); // key -> { at, value }
const running = new Map(); // key -> the fetch going on

let saving = null;
export function put(key, value) {
  kept.set(key, { at: Date.now(), value });
  saving ??= setTimeout(() => {
    saving = null;
    for (const [k, { at }] of kept) if (Date.now() - at > 7 * DAY) kept.delete(k);
    writeFileSync(`${FILE}.new`, JSON.stringify([...kept]));
    renameSync(`${FILE}.new`, FILE);
  }, 3000);
}

// The saved value, however old.
export const peek = (key) => kept.get(key)?.value ?? null;

export const drop = (key) => kept.delete(key);

// Someone asked for the newest: for a moment, lists older than a minute are not good enough.
let renewed = 0;
export const renew = () => { renewed = Date.now(); };

// The value of `key`, from `load` when there is none. Older than `time` it is fetched again:
// meanwhile the old one is returned, unless it is over a day old or `fresh` asks to wait.
// An old value also stands in when the fetch fails.
export async function keep(key, load, time = REFRESH, fresh = false) {
  const hit = kept.get(key);
  if (hit && time <= REFRESH && Date.now() - renewed < 5000 && hit.at < renewed - 60000) fresh = true;
  else if (hit && Date.now() - hit.at < time) return hit.value;
  if (!running.has(key)) {
    running.set(key, (async () => {
      try {
        const value = await load();
        put(key, value);
        return value;
      } catch (err) {
        if (!hit) throw err;
        console.error(`${key}: ${err.message}`);
        return hit.value;
      } finally {
        running.delete(key);
      }
    })());
  }
  return hit && !fresh && Date.now() - hit.at < DAY ? hit.value : running.get(key);
}
