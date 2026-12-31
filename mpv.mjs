// Plays episodes in mpv on this computer and remembers where each one stopped.
// mpv reports its position over a JSON IPC named pipe (Windows).
import { spawn } from "node:child_process";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { fetchText, source } from "./provider.mjs";

const FILE = join(dirname(fileURLToPath(import.meta.url)), ".data", "progress.json");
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

let current = null; // { quit, closed } of the open player
let count = 0;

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

// Resolves once the video is on screen, with the second it started from.
export async function play(id, title, ep, epId) {
  const { master, referer, subtitle } = await source(epId);
  const { video, audio } = await bestStream(master, referer);
  // One player at a time. Waiting for the old one also gets its position saved.
  current?.quit();
  await current?.closed;

  const saved = progress[id]?.eps[ep];
  const start = saved && !saved.done ? saved.time : 0;
  const path = `\\\\.\\pipe\\anichip-${process.pid}-${++count}`;
  // mpv.exe by name: plain "mpv" may pick mpv.com, which opens a terminal window next to the video.
  const child = spawn("mpv.exe", [
    `--input-ipc-server=${path}`,
    `--referrer=${referer}`,
    ...(audio ? [`--audio-file=${audio}`] : []),
    ...(subtitle ? [`--sub-file=${subtitle}`] : []),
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
  return { start };
}
