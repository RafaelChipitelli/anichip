// Tells MyAnimeList of each episode watched, when the person is signed in there, and of the shows paused, dropped
// and scored (notes.mjs). The episodes only ever move forward: one unmarked here, or a show taken out of the history,
// changes nothing on MyAnimeList. The scores given there are brought here once a day.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { progress, write } from "./mpv.mjs";
import { notes, saveNotes, stateOf } from "./notes.mjs";
import { DATA } from "./paths.mjs";

// `client` is the Client ID of an app registered at https://myanimelist.net/apiconfig, which may not be made
// public. So it is not in the code: it is put in the file by hand, and sync.mjs takes it to the other devices.
// Without one, the page does not show any of this.
const FILE = join(DATA, "mal.json"); // { client } and { token, refresh, expires, user, since, told, last, scores, pulled }, or { back, secret } while signed out
const API = "https://api.myanimelist.net/v2";
const LOGIN = "https://myanimelist.net/v1/oauth2";
const DAY = 24 * 60 * 60 * 1000;
let link = {};
try {
  if (existsSync(FILE)) link = JSON.parse(readFileSync(FILE, "utf8"));
} catch (err) {
  console.error(`mal.json: ${err.message}`); // written by hand, and the rest works without it
}
let error = null;
let later = 0; // when to go on after MyAnimeList refused
export const malClient = () => link.client ?? null;
export function useClient(client) {
  link = { client }; // a sign-in belongs to the Client ID it was made with
  error = null;
  write(FILE, link);
}

// Where each person goes to sign in. MyAnimeList sends them to `back` with a code, and with the state, by
// which an answer to a sign-in that was not started here is refused.
export function malState(back) {
  if (!link.client) return { on: false, url: null };
  if (link.token) return { on: true, user: link.user, last: link.last ?? null, error };
  if (link.back !== back) {
    link = { ...link, back, secret: Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("") };
    write(FILE, link);
  }
  const query = new URLSearchParams({ response_type: "code", client_id: link.client, redirect_uri: back, code_challenge: link.secret, state: proof(link.secret) });
  return { on: false, url: `${LOGIN}/authorize?${query}` };
}
const proof = (secret) => secret.slice(0, 16);

const form = (fields) => ({ body: new URLSearchParams(fields).toString(), headers: { "Content-Type": "application/x-www-form-urlencoded" } });
async function getToken(fields) {
  const res = await fetch(`${LOGIN}/token`, { method: "POST", ...form({ client_id: link.client, ...fields }), signal: AbortSignal.timeout(20000) });
  if ([400, 401].includes(res.status)) throw Object.assign(new Error("MyAnimeList did not accept the sign-in. Try again."), { refused: true });
  if (!res.ok) throw new Error(`MyAnimeList answered HTTP ${res.status}.`);
  const { access_token: token, refresh_token: refresh, expires_in: seconds } = await res.json();
  return { token, refresh, expires: Date.now() + seconds * 1000 };
}
async function ask(token, path, options = {}) {
  const res = await fetch(`${API}${path}`, { ...options, headers: { ...options.headers, Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw Object.assign(new Error(`MyAnimeList answered HTTP ${res.status}.`), { status: res.status });
  return res.json();
}

// The end of the sign-in: the address MyAnimeList sent the person to.
export async function signIn(address) {
  const answer = new URL(address).searchParams;
  const { back, secret } = link;
  if (link.token || !secret || answer.get("state") !== proof(secret)) throw new Error("This sign-in was not started here. Try again.");
  if (!answer.get("code")) throw new Error("MyAnimeList was not allowed to connect.");
  const tokens = await getToken({ grant_type: "authorization_code", code: answer.get("code"), code_verifier: secret, redirect_uri: back });
  const { name } = await ask(tokens.token, "/users/@me");
  // What was watched until now is not sent, only what comes next. After a sign-in that ended by itself, it goes on from there.
  const from = link.told && link.user === name ? { since: link.since, told: link.told, scores: link.scores }
    : { since: Date.now(), told: Object.fromEntries(shows().map(({ malId, top }) => [malId, top])) };
  link = { client: link.client, ...tokens, user: name, ...from };
  error = null;
  later = 0;
  write(FILE, link);
}
export function signOut() {
  const { client, ended, user, since, told, scores } = link;
  link = { client, ...(ended && { user, since, told, scores }) };
  error = null;
  write(FILE, link);
}

// The shows with something watched to the end: { malId, title, top, count, here }, where `top` is the last
// episode, `here` says that it was played, and not only marked, `at` is when, and `state` is paused, dropped or null.
const shows = () => Object.values(progress).flatMap(({ malId, title, eps, updatedAt: at }) => {
  const done = Object.keys(eps).filter((ep) => eps[ep].done && Number(ep) >= 1);
  if (!malId || !done.length) return [];
  const last = done.reduce((a, b) => (Number(b) > Number(a) ? b : a));
  return [{ malId, title, top: Math.floor(Number(last)), count: done.length, here: eps[last].duration > 0, at, state: stateOf(malId, at) }];
}).sort((a, b) => a.top - b.top); // of a show saved twice, the one further on counts

const STATES = { paused: "on_hold", dropped: "dropped" };
// What to change in an entry of the list, or null for nothing.
export function change({ top, count, here, at, state }, { num_episodes: total = 0, my_list_status: mine }) {
  // AniList keeps in one season what MyAnimeList may have in two, and then the episodes go past its total.
  const watched = total && top > total ? Math.min(count, total) : top;
  if (watched <= (mine?.num_episodes_watched ?? 0) || mine?.status === "completed" || mine?.is_rewatching) return null;
  const day = new Date(at).toLocaleDateString("sv"); // 2027-01-31
  const ends = Boolean(total) && watched >= total;
  return {
    num_watched_episodes: watched,
    status: ends ? "completed" : STATES[state] ?? "watching",
    ...(here && watched === 1 && !mine?.start_date && { start_date: day }),
    ...(here && ends && !mine?.finish_date && { finish_date: day }),
  };
}

// The same for what is said of a show: `want` has the state (of one paused, dropped, or gone on with) and the score
// that MyAnimeList was not told of, and `show` is what was watched of it here.
export function changeNote(want, show, { num_episodes: total = 0, my_list_status: mine }) {
  const sent = {};
  if ("score" in want && (want.score ?? 0) !== (mine?.score ?? 0)) sent.score = want.score ?? 0;
  if ("state" in want && mine?.status !== "completed" && !mine?.is_rewatching) {
    const status = STATES[want.state] ?? (Object.values(STATES).includes(mine?.status) ? "watching" : mine?.status);
    if (status !== mine?.status) sent.status = status;
  }
  if (!Object.keys(sent).length) return null;
  if (!mine) { // it comes into the list with what was watched of it
    const watched = !show ? 0 : total && show.top > total ? Math.min(show.count, total) : show.top;
    sent.num_watched_episodes = watched;
    sent.status ??= total && watched >= total ? "completed" : "watching";
  }
  return sent;
}
// What was said since the sign-in and is not there yet: [{ malId, want, at }], where `at` has the time of each part.
function unsaid() {
  const watched = {};
  for (const { malId, updatedAt } of Object.values(progress)) if (malId) watched[malId] = Math.max(watched[malId] ?? 0, updatedAt);
  return Object.entries(notes).flatMap(([key, n]) => {
    const parts = ["state", "score"].filter((part) => n[`${part}At`] > link.since && n[`${part}Sent`] !== n[`${part}At`]
      && !(part === "state" && n.state !== stateOf(key, watched[key]))); // watched after that: the next episode goes on with it there
    const of = (what) => Object.fromEntries(parts.map((part) => [part, n[what(part)]]));
    return Number(key) && parts.length ? [{ malId: Number(key), want: of((part) => part), at: of((part) => `${part}At`) }] : [];
  });
}
// The scores changed on MyAnimeList since the last time, which is in `link.scores`. The entry says when it last
// changed, but not if that was the score, so its time only counts the first time.
async function pull() {
  const mine = link;
  const list = [];
  for (let offset = 0, more = true; more; offset += 1000) {
    const { data, paging } = await ask(link.token, `/users/@me/animelist?fields=list_status&nsfw=true&limit=1000&offset=${offset}`);
    list.push(...data);
    more = Boolean(paging?.next);
  }
  if (link !== mine) return;
  const going = new Set(unsaid().filter(({ want }) => "score" in want).map(({ malId }) => malId));
  const scores = (link.scores ??= {});
  for (const { node: { id }, list_status: { score, updated_at: changed } } of list) {
    if (going.has(id)) continue;
    const { score: here = null, scoreAt = 0 } = notes[id] ?? {};
    const at = Date.parse(changed) || Date.now();
    const isNew = id in scores ? score !== scores[id] : score && at > scoreAt;
    scores[id] = score;
    if (!isNew || (here ?? 0) === score) continue;
    const time = Math.max(at, scoreAt + 1);
    notes[id] = { ...notes[id], score: score || null, scoreAt: time, scoreSent: time };
  }
  link.pulled = Date.now();
  saveNotes();
  write(FILE, link);
}

const pause = () => new Promise((resolve) => setTimeout(resolve, 500)); // MyAnimeList blocks who asks too fast
// The entry as it is now, which may have been changed on the site or by another device, and then what `decide` says
// to change in it. Gives what was sent, or null.
async function patch(malId, decide) {
  const mine = link;
  const path = `/anime/${malId}`;
  try {
    const sent = decide(await ask(link.token, `${path}?fields=${encodeURIComponent("num_episodes,my_list_status{start_date,finish_date}")}`));
    if (sent && link === mine) await ask(link.token, `${path}/my_list_status`, { method: "PATCH", ...form(sent) });
    return sent;
  } catch (err) {
    if (![400, 404].includes(err.status)) throw err; // this show is not accepted there: the others go on
    console.error(`mal: ${malId}: ${err.message}`);
    return null;
  }
}

let seen = {}; // what was new the last time: it is sent if it is still there, which leaves time to undo a mark
async function send() {
  const mine = link;
  if (link.expires - Date.now() < 3 * DAY) { // also with nothing to send, or it would end after a month without watching
    const tokens = await getToken({ grant_type: "refresh_token", refresh_token: link.refresh });
    if (link !== mine) return; // signed out meanwhile
    Object.assign(link, tokens);
    write(FILE, link);
  }
  if (Date.now() - (link.pulled ?? 0) > DAY) await pull();
  if (link !== mine) return;
  // An old show may also arrive later, from another device.
  const fresh = shows().filter(({ malId, top, at }) => at > link.since && top > (link.told[malId] ?? 0));
  const said = unsaid();
  const before = seen;
  seen = Object.fromEntries([...fresh.map(({ malId, top }) => [malId, top]), ...said.map(({ malId, want }) => [`note ${malId}`, JSON.stringify(want)])]);
  for (const show of fresh.filter(({ malId, top }) => before[malId] === top)) {
    const sent = await patch(show.malId, (entry) => change(show, entry));
    if (link !== mine) return;
    link.told[show.malId] = show.top;
    if (sent) link.last = { title: show.title, ep: sent.num_watched_episodes, at: Date.now() };
    write(FILE, link);
    await pause();
  }
  for (const { malId, want, at } of said.filter((n) => before[`note ${n.malId}`] === JSON.stringify(n.want))) {
    await patch(malId, (entry) => changeNote(want, shows().findLast((s) => s.malId === malId), entry));
    if (link !== mine) return;
    for (const part of Object.keys(want)) if (notes[malId][`${part}At`] === at[part]) notes[malId][`${part}Sent`] = at[part];
    if ("score" in want) (link.scores ??= {})[malId] = want.score ?? 0;
    saveNotes();
    write(FILE, link);
    await pause();
  }
  error = null;
}

let running = null;
// Now and then, half a minute apart. Never throws: see malState().
export function tellMal() {
  if (!link.token || Date.now() < later) return Promise.resolve();
  const mine = link;
  running ??= send().catch((err) => {
    console.error(`mal: ${err.message}`);
    if (link !== mine) return;
    const offline = err.name === "TimeoutError" || err instanceof TypeError;
    later = Date.now() + (offline ? 0 : 10 * 60 * 1000);
    if (err.refused || err.status === 401) {
      link.ended = true;
      write(FILE, link);
    }
    error = offline ? "MyAnimeList did not answer. It will be tried again."
      : err.refused || err.status === 401 ? "MyAnimeList does not accept this sign-in anymore. Sign out and in again."
        : `${err.message} It will be tried again.`;
  }).finally(() => { running = null; });
  return running;
}
