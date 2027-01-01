// The backup of provider.mjs: miruro.cx, which has its videos on other servers.
// Ported from the miruro_* functions of ani-cli 5.2.4. Its pages carry the data as JavaScript.
import { fetchText } from "./provider.mjs";
import { byLanguage } from "./subtitles.mjs";

const BASE = "https://miruro.cx";
const page = (path) => fetchText(`${BASE}${path}`, null, true, true);
// Who keeps the videos, the best first. The others are tried last: mpv cannot play all of them.
const KEEPERS = ["bee", "sun"];
const rank = (keeper) => (KEEPERS.indexOf(keeper) + KEEPERS.length + 1) % (KEEPERS.length + 1);

// The show with this MAL id, looked up by its titles: { id, dub }, where dub is how many episodes have
// an English dub.
export async function find(mal, titles) {
  for (const title of titles) {
    const html = await page(`/search?q=${encodeURIComponent(title)}`);
    for (const item of html.split(/(?=\{id:"[^"]+",external_ids:)/).slice(1)) {
      if (item.match(/[{,]mal:\["(\d+)"/)?.[1] !== String(mal)) continue;
      return { id: item.match(/id:"([^"]+)"/)[1], dub: Number(item.match(/episode_counts:\{[^}]*dub:(\d+)/)?.[1]) || 0 };
    }
  }
  throw new Error(`The backup does not have ${titles[0]}.`);
}

const numbers = (html) => [...new Set([...html.matchAll(/[,{;]number:([\d.]+)|\.number=([\d.]+)/g)].map((m) => Number(m[1] ?? m[2])))];

// As episodes() of provider.mjs.
export async function episodes(id) {
  const found = numbers(await page(`/watch/${id}/x?ep=1`)).sort((a, b) => a - b);
  return found.map((n) => ({ epId: `spare:${id}:${n}`, ep: String(n) }));
}

// The servers of an episode: [{ keeper, master, referer, subtitles, times }].
function servers(html, kind) {
  const at = html.indexOf("tracks:[");
  const before = html.slice(html.lastIndexOf("(function(", at), at);
  const track = html.slice(at, html.indexOf("],config:", at)).split(/(?=\{track:")/).find((t) => t.startsWith(`{track:"${kind}"`)) ?? "";
  return track.split(/(?=\{provider:")/).slice(1).flatMap((part) => {
    // What several have in common is in variables before the tracks: a[0]={...};a[1]={...};
    const shared = [...part.matchAll(/(?:subtitles|skipTimes):([\w$]+)[,}]/g)].map((m) => m[1]);
    const all = part + [...before.matchAll(/([\w$]+)\[\d+\]=\{[^}]*\}/g)].filter((m) => shared.includes(m[1])).map((m) => m[0]).join("");
    const subtitles = byLanguage([...all.matchAll(/label:"([^"]*)",file:"([^"]*)"[^}]*?default:(true|!0)?/g)]
      .map(([, label, file, first]) => ({ label, src: new URL(file, BASE).href, default: Boolean(first) })));
    const time = (name) => all.match(new RegExp(`kind:"${name}",start:([\\d.]+),end:([\\d.]+)`))?.slice(1).map(Number);
    return part.split(/(?=\{server:")/).slice(1).flatMap((server) => {
      const master = server.match(/url:"([^"]+)",format:"hls"/)?.[1];
      const referer = server.match(/Referer:"([^"]*)"/)?.[1];
      return master && referer ? [{ keeper: part.match(/provider:"([^"]*)"/)[1], master, referer, subtitles, times: { op: time("intro"), ed: time("outro") } }] : [];
    });
  });
}

// As source() of provider.mjs, with `backup` set: its servers want Origin as well as Referer.
export async function source(id, ep, dub = false) {
  const html = await page(`/watch/${id}/x?ep=${ep}`);
  if (!numbers(html).includes(Number(ep))) throw new Error(`The backup does not have episode ${ep}.`); // it would show another one
  for (const kind of dub ? ["dub", "ssub", "sub"] : ["ssub", "sub"]) {
    const list = servers(html, kind).sort((a, b) => Boolean(b.subtitles.length) - Boolean(a.subtitles.length) || rank(a.keeper) - rank(b.keeper));
    for (const { keeper, ...file } of list) {
      const playlist = await fetchText(file.master, file.referer, false, true).catch(() => "");
      if (playlist.startsWith("#EXTM3U")) return { ...file, playlist, dub: kind === "dub", backup: true };
    }
  }
  throw new Error(`The backup has no video of episode ${ep}.`);
}
