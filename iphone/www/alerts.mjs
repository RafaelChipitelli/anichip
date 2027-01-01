// The notification of a new episode, for the shows that are up to date. This works out what to wait for and
// App.swift does the rest (Alerts there), since it also runs while the app is closed.
//
// An episode is on the site some time after it goes on air: most in two hours, but each show tends to
// take as long as it did the last times. That is when the notification is set to show. Before it, iOS
// lets App.swift look at the site now and then, which brings it forward or puts it off.
import { existsSync, readFileSync } from "node:fs";
import { keep, peek } from "./cache.mjs";
import { airTimes } from "./library.mjs";
import { progress, write } from "./mpv.mjs";
import { stateOf } from "./notes.mjs";
import { UA, listUrl } from "./provider.mjs";
import { episodes, source } from "./videos.mjs";

const FILE = "alerts.json"; // [{ id, title, ep, aired, at, url, find, agent }], read by App.swift
const HOUR = 3600;
const USUAL = 2 * HOUR;
const MARGIN = HOUR / 4;

// How long after going on air the last three episodes were put on the site, in seconds: the one in the middle.
const delayOf = (id, mal, ep) => keep(`delay ${mal} ${ep}`, async () => {
  const aired = await airTimes(mal);
  const found = [];
  for (const e of (await episodes(id)).slice(-3)) {
    const file = aired[e.ep] && (await source(e.epId));
    if (!file?.subtitles.length || file.backup) continue;
    const res = await fetch(file.subtitles[0].src, { headers: { "User-Agent": UA, Referer: file.referer } });
    const at = Date.parse(res.headers.get("last-modified")) / 1000;
    if (at > aired[e.ep]) found.push(at - aired[e.ep]);
  }
  return found.length ? found.sort((a, b) => a - b)[Math.floor(found.length / 2)] : USUAL;
}, 7 * 24 * HOUR * 1000);

// `on` is the choice in the settings, and `nameOf` gives a title as the person wants it.
export async function planAlerts(on, nameOf) {
  const now = Date.now() / 1000;
  const before = existsSync(FILE) ? JSON.parse(readFileSync(FILE)) : [];
  const plan = [];
  for (const [id, { title, last, eps, malId: mal, meta, updatedAt }] of on ? Object.entries(progress) : []) {
    if (!eps[last]?.done || stateOf(mal ?? id, updatedAt)) continue;
    const ep = String(Math.floor(Number(last)) + 1);
    const known = before.find((a) => a.id === id && a.ep === ep);
    const aired = meta?.next?.episode === Number(ep) ? meta.next.airingAt : known?.aired;
    if (!aired || now - aired > 7 * 24 * HOUR) continue;
    let at;
    if (aired > now) at = aired + MARGIN + (await delayOf(id, mal, ep).catch(() => USUAL));
    else if ((await episodes(id).catch(() => [])).some((e) => e.ep === ep)) continue; // it is there, and the page shows it
    else at = Math.max(known?.at ?? 0, now + HOUR);
    const own = id.startsWith("mal-") ? peek(`site ${mal}`)?.id : id;
    plan.push({ id, title: nameOf(id, title), ep, aired, at, ...(own && { url: listUrl(own), find: `data-number=.{0,2}"${ep}\\\\?"`, agent: UA }) });
  }
  if (JSON.stringify(plan) !== JSON.stringify(before)) write(FILE, plan);
  tell("alerts", true);
}
