// Plays episodes in mpv on this computer and remembers where each one stopped.
// mpv reports its position over a JSON IPC named pipe (Windows).
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import { join } from "node:path";
import { DATA, MPV } from "./paths.mjs";
import { fetchText, source } from "./provider.mjs";
import { pick } from "./subtitles.mjs";

const FILE = join(DATA, "progress.json");
const DONE_AT = 0.8; // an episode counts as watched from this part of it on
const SAVE_EVERY = 5000;

// anime id -> { title, last, updatedAt, eps: { [ep]: { time, duration, done } } }
// library.mjs adds malId and meta (cover, episode count and so on).
export const progress = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : {};

export function persist() {
  // Write aside and rename, so a crash cannot leave half a file.
  writeFileSync(`${FILE}.new`, JSON.stringify(progress, null, 2));
  renameSync(`${FILE}.new`, FILE);
}

function save(id, title, ep, time, duration) {
  const show = (progress[id] ??= { eps: {} });
  const done = Boolean(show.eps[ep]?.done) || time >= duration * DONE_AT;
  show.eps[ep] = { time: Math.floor(time), duration: Math.floor(duration), done };
  Object.assign(show, { title, last: ep, updatedAt: Date.now() });
  persist();
}

// Given the master playlist, mpv opens every quality before playing, which takes about 5s more.
// Returns the best quality and the default audio track, when the audio is separate.
async function bestStream(master, referer) {
  const lines = (await fetchText(master, referer)).split(/\r?\n/);
  let video = null;
  let audio = null;
  let best = 0;
  lines.forEach((line, i) => {
    const bandwidth = Number(line.match(/^#EXT-X-STREAM-INF:.*\bBANDWIDTH=(\d+)/)?.[1] ?? 0);
    if (bandwidth > best) {
      best = bandwidth;
      video = new URL(lines[i + 1], master).href;
    }
    if (line.startsWith("#EXT-X-MEDIA:TYPE=AUDIO") && line.includes("DEFAULT=YES")) {
      const uri = line.match(/URI="([^"]+)"/)?.[1];
      if (uri) audio = new URL(uri, master).href;
    }
  });
  return { video: video ?? master, audio };
}

const SUBS = join(DATA, "subs");
// Saves the subtitles as "<language>.vtt", which is the name mpv lists them by, and returns the
// files with the chosen one first. The others only make it if they arrive soon.
async function saveSubtitles(subtitles, chosen, referer) {
  const texts = await Promise.all(subtitles.map(({ src }) => Promise.race([
    fetchText(src, referer, false).catch(() => null),
    ...(src === chosen.src ? [] : [new Promise((resolve) => setTimeout(resolve, 3000, null))]),
  ])));
  rmSync(SUBS, { recursive: true, force: true });
  mkdirSync(SUBS, { recursive: true });
  const files = [];
  subtitles.forEach(({ lang, src }, i) => {
    const file = join(SUBS, `${lang.replace(/[^\w ()-]/g, "")}.vtt`);
    if (texts[i]) writeFileSync(file, texts[i]);
    if (src === chosen.src) files.unshift(texts[i] ? file : src);
    else if (texts[i]) files.push(file);
  });
  return files;
}

let current = null; // { quit, closed } of the open player
let count = 0;

export async function stop() {
  current?.quit();
  await current?.closed;
}

function openPipe(path, child) {
  return new Promise((resolve, reject) => {
    const attempt = () => {
      if (child.exitCode !== null) return reject(new Error("mpv closed before it was ready."));
      const pipe = connect(path);
      pipe.once("connect", () => resolve(pipe));
      pipe.once("error", () => setTimeout(attempt, 100)); // mpv has not created it yet
    };
    attempt();
  });
}

// Resolves once the video is on screen, with the second it started from and the subtitle language.
export async function play(id, title, ep, epId, wanted) {
  const { master, referer, subtitles } = await source(epId);
  const subtitle = pick(subtitles, wanted);
  const [{ video, audio }, files] = await Promise.all([
    bestStream(master, referer),
    subtitle ? saveSubtitles(subtitles, subtitle, referer) : [],
  ]);
  // One player at a time. Waiting for the old one also gets its position saved.
  await stop();

  const saved = progress[id]?.eps[ep];
  const start = saved && !saved.done ? saved.time : 0;
  const path = `\\\\.\\pipe\\anichip-${process.pid}-${++count}`;
  const child = spawn(MPV, [
    `--input-ipc-server=${path}`,
    `--referrer=${referer}`,
    ...(audio ? [`--audio-file=${audio}`] : []),
    ...files.map((file) => `--sub-file=${file}`),
    ...(files.length ? ["--sid=1"] : []),
    // Same title ani-cli sets: the per-show profiles in mpv.conf match on it.
    `--force-media-title=${title} Episode ${ep}`,
    `--start=${start}`,
    "--force-window=immediate",
    "--",
    video,
  ], { stdio: "ignore" });

  let time = null;
  let duration = null;
  const store = () => { if (time !== null && duration) save(id, title, ep, time, duration); };
  const timer = setInterval(store, SAVE_EVERY);
  const closed = new Promise((resolve) => {
    child.once("error", resolve);
    child.once("exit", resolve);
  }).then((err) => {
    clearInterval(timer);
    store();
    return err;
  });
  const me = (current = { quit: () => child.kill(), closed });
  closed.then(() => { if (current === me) current = null; });

  const failed = closed.then((err) => {
    throw new Error(err instanceof Error ? `Could not start mpv: ${err.message}` : "mpv closed before the video loaded.");
  });
  const playing = openPipe(path, child).then((pipe) => new Promise((resolve) => {
    me.quit = () => pipe.write('{"command":["quit"]}\n');
    pipe.on("error", () => {}); // mpv closing the pipe; the exit handler does the rest
    pipe.write('{"command":["observe_property",1,"time-pos"]}\n{"command":["observe_property",2,"duration"]}\n');
    let rest = "";
    pipe.on("data", (chunk) => {
      const lines = (rest + chunk).split("\n");
      rest = lines.pop();
      for (const line of lines) {
        const msg = JSON.parse(line);
        if (msg.event !== "property-change" || typeof msg.data !== "number") continue;
        if (msg.id === 1) time = msg.data;
        else duration = msg.data;
        if (time !== null && duration) resolve();
      }
    });
  }));
  await Promise.race([playing, failed]);
  return { start, lang: subtitle?.lang ?? null };
}
