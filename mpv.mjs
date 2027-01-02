// Plays episodes in mpv on this computer and remembers where each one stopped.
// mpv reports its position over a JSON IPC named pipe (Windows).
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import { join } from "node:path";
import { DATA, MPV, ROOT } from "./paths.mjs";
import { ask } from "./status.mjs";
import { pick } from "./subtitles.mjs";
import { fetchText } from "./provider.mjs";
import { episodes, malId, source, subtitleText } from "./videos.mjs";

const FILE = join(DATA, "progress.json");
// An episode counts as watched when its ending starts, or from this part of it on when that is not known.
// `ending` is [from, to, length of the video it was measured on].
const DONE_AT = 0.9;
const doneAt = (duration, ending) =>
  (ending && ending[0] > duration / 2 && !(ending[2] && Math.abs(ending[2] - duration) > 5) ? Math.min(ending[0], duration * 0.95) : duration * DONE_AT);
const SAVE_EVERY = 5000;

// anime id -> { title, last, updatedAt, eps: { [ep]: { time, duration, done } } }
// library.mjs adds malId and meta (cover, episode count and so on).
export const progress = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : {};

export function write(file, data) {
  // Write aside and rename, so a crash cannot leave half a file.
  writeFileSync(`${file}.new`, JSON.stringify(data, null, 2));
  renameSync(`${file}.new`, file);
}
export const persist = () => write(FILE, progress);

function save(id, title, ep, time, duration, ending) {
  const show = (progress[id] ??= { eps: {} });
  const done = Boolean(show.eps[ep]?.done) || time >= doneAt(duration, ending);
  show.eps[ep] = { time: Math.floor(time), duration: Math.floor(duration), done };
  Object.assign(show, { title, last: ep, updatedAt: Date.now() });
  persist();
}

// Given the master playlist, mpv opens every quality before playing, which takes about 5s more.
// Returns the best quality and the audio track, when the audio is separate: the English one for a
// dub, else the default.
function bestStream({ master, playlist, dub }) {
  const lines = playlist.split(/\r?\n/);
  let video = null;
  let audio = null;
  let best = 0;
  const tracks = lines.filter((line) => line.startsWith("#EXT-X-MEDIA:TYPE=AUDIO"));
  const track = (dub && tracks.find((line) => /LANGUAGE="en/.test(line))) || tracks.find((line) => line.includes("DEFAULT=YES"));
  const uri = track?.match(/URI="([^"]+)"/)?.[1];
  if (uri) audio = new URL(uri, master).href;
  lines.forEach((line, i) => {
    const bandwidth = Number(line.match(/^#EXT-X-STREAM-INF:.*\bBANDWIDTH=(\d+)/)?.[1] ?? 0);
    if (bandwidth > best) {
      best = bandwidth;
      video = new URL(lines[i + 1], master).href;
    }
  });
  return { video: video ?? master, audio };
}

// The text of a playlist for mpv to read from a file, which saves it opening the address twice. Null when it
// has to be read from its address: it did not arrive, or goes on growing.
// ffmpeg also skips a whole segment when jumping into it if its first picture is stamped a few frames before the
// time the playlist gives it, and most are: it resumed up to 5s late, after downloading what it skipped. So all
// of them start 0.2s earlier here, which the last one makes up for.
async function readPlaylist(url, { referer, backup }) {
  const text = await fetchText(url, referer, false, backup).catch(() => "");
  const lengths = [...text.matchAll(/^#EXTINF:([\d.]+)/gm)].map((m) => Number(m[1]));
  if (!text.includes("#EXT-X-ENDLIST") || lengths.length < 2) return null;
  const early = lengths[0] > 1 ? 0.2 : 0;
  let i = 0;
  return text.split(/\r?\n/).map((line) => {
    if (line.startsWith("#EXTINF:")) {
      const length = lengths[i++] + (i === lengths.length ? early : i === 1 ? -early : 0);
      return line.replace(/[\d.]+/, length.toFixed(6));
    }
    if (!line || line.startsWith("#")) return line.replace(/URI="([^"]+)"/, (_, uri) => `URI="${new URL(uri, url).href}"`);
    return new URL(line, url).href;
  }).join("\n");
}
// What to open for a playlist: the file, or the address without one.
function playlistFile(name, url, text) {
  if (!text) return url;
  const file = join(DATA, `${name}.m3u8`);
  writeFileSync(file, text);
  return file;
}

const SUBS = join(DATA, "subs");
// Saves a subtitle as "<language>.vtt", which is the name mpv lists it by.
function saveSubtitle(lang, text) {
  const file = join(SUBS, `${lang.replace(/[^\w ()-]/g, "")}.vtt`);
  writeFileSync(file, text);
  return file;
}
// Writes what was prepared for an episode: { video, audio, sub }, as mpv takes them.
function put(file) {
  rmSync(SUBS, { recursive: true, force: true });
  mkdirSync(SUBS, { recursive: true });
  const { subtitle, text } = file;
  return {
    video: playlistFile("video", file.video, file.videoList),
    audio: file.audio && playlistFile("audio", file.audio, file.audioList),
    sub: subtitle && (text ? saveSubtitle(subtitle.lang, text) : subtitle.src),
  };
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

// What mpv needs to open an episode.
async function prepare(epId, wanted, wantDub) {
  const file = await source(epId, wantDub);
  const { referer, times, dub, backup } = file;
  const { video, audio } = bestStream(file);
  const subtitle = pick(file.subtitles, wanted);
  const textOf = ({ src }) => subtitleText(src, file, false).catch(() => null);
  const [videoList, audioList, text] = await Promise.all([readPlaylist(video, file), audio && readPlaylist(audio, file), subtitle && textOf(subtitle)]);
  const headers = backup ? [`Origin: ${new URL(referer).origin}`] : [];
  // The other languages wait until the video is on screen.
  const others = () => file.subtitles.filter((s) => s !== subtitle).map(async (s) => ({ lang: s.lang, text: await textOf(s) }));
  return { video, audio, videoList, audioList, subtitle, text, others, referer, headers, times, dub, lang: subtitle?.lang ?? null };
}
// The episode most likely next, prepared before it is asked for. Only one, and not for long: the addresses expire.
const READY_FOR = 5 * 60 * 1000;
let ready = null; // { key, at, file }
const isReady = (key) => ready?.key === key && Date.now() - ready.at < READY_FOR;
export function getReady(...asked) {
  const key = asked.join();
  if (isReady(key)) return;
  const mine = ready = { key, at: Date.now(), file: prepare(...asked) };
  mine.file.catch(() => { if (ready === mine) ready = null; }); // the click tries again
}
function prepared(...asked) {
  const { file } = isReady(asked.join()) ? ready : {};
  ready = null;
  return file ?? prepare(...asked);
}
// English subtitles are off over English voices, until the person turns them on in the player.
const silent = (file, wanted) => file.dub && (wanted ?? "English") === "English";
const NO_DUB = (ep) => `Episode ${ep} has no English dub yet, so it is in the original audio.`;

// The times the site does not have may be on AniSkip, where people send them in. They come with the
// length of the video they are from, so the player can leave out those of a different cut.
async function missingTimes(id, ep, times) {
  const types = ["op", "ed"].filter((type) => !times[type]);
  const mal = types.length && (await malId(id));
  if (!mal) return times;
  const query = `${types.map((type) => `types[]=${type}`).join("&")}&episodeLength=0`;
  const res = await ask("aniskip", `https://api.aniskip.com/v2/skip-times/${mal}/${ep}?${query}`, { signal: AbortSignal.timeout(10000) });
  const { results = [] } = await res.json();
  const found = results.map((r) => [r.skipType, [r.interval.startTime, r.interval.endTime, r.episodeLength]]);
  return { ...Object.fromEntries(found), ...Object.fromEntries(Object.entries(times).filter(([, t]) => t)) };
}
export const isOpen = () => Boolean(current);
export const isPlaying = (id) => current?.id === id;
const startOf = (id, ep) => {
  const saved = progress[id]?.eps[ep];
  return saved && !(saved.done && saved.time >= saved.duration * DONE_AT) ? saved.time : 0; // one seen to the end starts again
};
// Same title ani-cli sets: the per-show profiles in mpv.conf match on it.
const mediaTitle = (title, ep) => `${title} Episode ${ep}`;

// `name` is the title to show on screen, when it is not the one in `title`, and `dub` asks for the
// English dub. `restart` plays from the start an episode that was left in the middle. Resolves once the video is on screen, with the second it started from, the subtitle
// language and if it is dubbed.
export async function play(id, title, ep, epId, { wanted, name = title, dub: wantDub = false, restart = false }) {
  const first = await prepared(epId, wanted, wantDub);
  const { referer, headers, times, lang, dub } = first;
  // One player at a time. Waiting for the old one also gets its position saved.
  await stop();

  const { video, audio, sub } = put(first);
  const start = restart ? 0 : startOf(id, ep);
  const path = `\\\\.\\pipe\\anichip-${process.pid}-${++count}`;
  const child = spawn(MPV, [
    `--input-ipc-server=${path}`,
    `--script=${join(ROOT, "player.lua")}`,
    `--referrer=${referer}`,
    ...headers.map((header) => `--http-header-fields=${header}`),
    ...(audio ? [`--audio-file=${audio}`] : []),
    ...(sub ? [`--sub-file=${sub}`, `--sid=${silent(first, wanted) ? "no" : 1}`] : []),
    `--force-media-title=${mediaTitle(title, ep)}`,
    `--start=${start}`,
    "--force-window=immediate",
    // For the playlists in files: the addresses in them may be opened, and kept in the cache as from the internet.
    "--demuxer-lavf-o-append=protocol_whitelist=file,http,https,tcp,tls,crypto,data",
    "--cache=yes",
    "--no-resume-playback", // mpv would take what it saved of any episode as of this one, as they all open the same file
    "--demuxer-lavf-analyzeduration=0.5", // enough to know the picture and the sound of these, in place of 5s
    "--",
    video,
  ], { stdio: "ignore" });

  let time = null;
  let duration = null;
  let ending = times.ed;
  const store = () => { if (time !== null && duration) save(id, title, ep, time, duration, ending); };
  const timer = setInterval(store, SAVE_EVERY);
  const closed = new Promise((resolve) => {
    child.once("error", resolve);
    child.once("exit", resolve);
  }).then((err) => {
    clearInterval(timer);
    store();
    return err;
  });
  const me = (current = { id, quit: () => child.kill(), closed });
  closed.then(() => { if (current === me) current = null; });

  const failed = closed.then((err) => {
    throw new Error(err instanceof Error ? `Could not start mpv: ${err.message}` : "mpv closed before the video loaded.");
  });
  const playing = openPipe(path, child).then((pipe) => new Promise((resolve) => {
    const send = (...command) => pipe.write(`${JSON.stringify({ command })}\n`);
    const observe = () => {
      send("observe_property", 1, "time-pos");
      send("observe_property", 2, "duration");
      send("observe_property", 3, "current-tracks/sub/title");
    };
    me.quit = () => send("quit");
    pipe.on("error", () => {}); // mpv closing the pipe; the exit handler does the rest

    // The button for the episode after this one. With one, the window stays open at the end.
    let next = null;
    const offerNext = async () => {
      const list = await episodes(id).catch(() => []);
      const at = list.findIndex((e) => e.ep === ep);
      next = at < 0 ? null : list[at + 1] ?? null;
      send("set_property", "keep-open", next ? "yes" : "no");
      send("script-message", "anichip-next", next?.ep ?? "");
    };

    const sendTimes = async (known) => {
      const of = ep;
      ending = known.ed;
      send("script-message", "anichip-times", JSON.stringify(known));
      const all = await missingTimes(id, ep, known).catch(() => known);
      if (ep !== of) return;
      ending = all.ed;
      send("script-message", "anichip-times", JSON.stringify(all));
    };

    // Opens it in the same window, so full screen and volume stay as they are.
    let keepSubs = false; // turned on by the person over a dub
    let opened = silent(first, wanted) ? null : lang; // the subtitles it was opened with, and the ones on screen now
    let shown = null;
    let switching = false; // from the order to open it until mpv starts on it
    const language = () => (shown && shown !== opened ? shown : wanted); // another one picked in the player is the one to go on with
    let asking = false; // from the press of the button until the episode is ready to open
    const openNext = async () => {
      if (asking) return;
      const to = next;
      asking = true;
      try {
        if (shown && shown !== opened) keepSubs ||= !opened;
        wanted = language();
        const file = await prepared(to.epId, wanted, wantDub);
        if (current !== me) return; // closed meanwhile: the files are of another player now
        const noSubs = silent(file, wanted) && !keepSubs;
        opened = noSubs ? null : file.lang;
        store();
        switching = true;
        time = duration = null;
        ep = to.ep;
        send("unobserve_property", 1);
        send("unobserve_property", 2);
        send("unobserve_property", 3);
        send("set_property", "referrer", file.referer);
        send("set_property", "http-header-fields", file.headers);
        const { video, audio, sub } = put(file);
        others = file.others;
        send("set_property", "audio-files", audio ? [audio] : []);
        send("set_property", "sub-files", sub ? [sub] : []);
        send("set_property", "force-media-title", mediaTitle(title, ep));
        send("set_property", "start", String(startOf(id, ep)));
        send("loadfile", video, "replace", -1, sub ? `sid=${noSubs ? "no" : 1}` : "");
        send("set_property", "pause", false);
        send("script-message", "anichip-next", "");
        if (wantDub && !file.dub) send("show-text", NO_DUB(ep), 5000);
        else if (wanted && file.lang && file.lang !== wanted) send("show-text", `Subtitles: ${file.lang}`, 5000);
        offerNext();
        sendTimes(file.times);
      } catch {
        send("show-text", `Episode ${to.ep} did not open. Try again in a minute.`, 5000);
        send("script-message", "anichip-next", to.ep);
      } finally {
        asking = false;
      }
    };

    // Once an episode is on screen: the subtitles in the other languages, in their order.
    let others = first.others;
    const addOthers = async () => {
      const of = ep;
      const texts = others();
      others = null;
      for (const found of texts) {
        const { lang, text } = await found;
        if (ep !== of || current !== me) return;
        if (text) send("sub-add", saveSubtitle(lang, text), "auto");
      }
    };

    observe();
    if (name !== title) send("script-message", "anichip-name", name);
    offerNext();
    sendTimes(times);
    let rest = "";
    pipe.on("data", (chunk) => {
      const lines = (rest + chunk).split("\n");
      rest = lines.pop();
      for (const line of lines) {
        const msg = JSON.parse(line);
        if (msg.event === "client-message" && msg.args[0] === "anichip-open-next") openNext();
        if (msg.event === "start-file" && switching) {
          switching = false;
          observe();
        }
        if (msg.event === "property-change" && msg.id === 3 && !switching) shown = msg.data?.replace(/\.vtt$/, "");
        if (msg.event !== "property-change" || switching || typeof msg.data !== "number") continue;
        if (msg.id === 1) time = msg.data;
        else duration = msg.data;
        if (time === null || !duration) continue;
        resolve();
        if (others) addOthers().catch(() => {});
        // A minute before the ending, when the next one may be asked for.
        if (next && !asking && next.ep !== ep && time > doneAt(duration, ending) - 60) getReady(next.epId, language(), wantDub);
      }
    });
  }));
  await Promise.race([playing, failed]);
  return { start, lang, dub };
}
