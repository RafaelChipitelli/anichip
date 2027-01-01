// Which of the sites anichip depends on are working. A request that fails gets its site tested, and
// only the test decides, so one lost answer does not count as the site being down. Nothing is tested
// while all goes well, unless the health page asks.
import * as spare from "./miruro.mjs";
import { episodes, search, source, fetchText } from "./provider.mjs";

const SLOW = 6000; // of a test, which takes one to four requests
const TIMEOUT = 12000;
const AGAIN = { ok: 3000, other: 20000 }; // failures this close to a test share it, by what it found

const NAMES = {
  internet: "Your internet connection", site: "The video site", video: "The video site", backup: "The backup video site", anilist: "AniList",
  anizip: "ani.zip", aniskip: "AniSkip", github: "GitHub",
};
// The first episode of a show that is always there, or null while the lists do not work.
const sample = async () => {
  const [show] = await search("frieren");
  return show ? (await episodes(show.id))[0] ?? null : null;
};
const answer = async (key, url, options) => {
  const res = await ask(key, url, options);
  if (res.status === 429) throw failure(key, new Error("HTTP 429"), 429);
  return res.json();
};
const TESTS = {
  internet: () => fetch("http://www.msftconnecttest.com/connecttest.txt", { signal: AbortSignal.timeout(5000) }), // the one Windows uses
  site: async () => { if (!(await sample())) throw new Error("no results"); },
  video: async () => {
    const episode = await sample().catch(() => null);
    if (!episode) return "It cannot be checked while the search does not work.";
    const { master, referer } = await source(episode.epId);
    await fetchText(master, referer);
  },
  backup: async () => { await spare.source((await spare.find(52991, ["frieren"])).id, "1"); },
  anilist: async () => {
    const { data } = await answer("anilist", "https://graphql.anilist.co", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: "{ Media(id: 1) { id } }" }) });
    if (!data?.Media) throw new Error("no data");
  },
  anizip: async () => { if (!(await answer("anizip", "https://api.ani.zip/mappings?mal_id=1")).episodes) throw new Error("no data"); },
  aniskip: async () => { await answer("aniskip", "https://api.aniskip.com/v2/skip-times/1/1?types[]=op&episodeLength=0"); },
  github: async () => { await answer("github", "https://github.com/RafaelChipitelli/anichip/releases/latest/download/update.json"); },
};

// key -> { key, state, reason, since }, where state is "ok", "slow", "down", or "unknown" when it
// was not tested or cannot be, and since is when a problem was first seen.
const services = Object.fromEntries(Object.keys(TESTS).map((key) => [key, { key, state: "unknown", reason: null, since: null }]));
export const status = () => Object.values(services);

function reasonOf({ name, code, service }) {
  if (name === "TimeoutError") return "It is not answering.";
  if (code === 429) return "It asked anichip to slow down. This usually passes in a minute.";
  if (code === 403) return "It is refusing the requests of anichip.";
  if (code >= 500) return `It answers with an error (${code}), so the problem is on its side.`;
  if (service && !code) return "anichip could not connect to it.";
  return "It does not answer the way it used to, so anichip may need an update.";
}

const running = {}; // key -> the test going on
const testedAt = {};
export function test(key, force = false) {
  if (!running[key] && !force && Date.now() - testedAt[key] < (AGAIN[services[key].state] ?? AGAIN.other)) return Promise.resolve(services[key]);
  return (running[key] ??= run(key).finally(() => { delete running[key]; }));
}
async function run(key) {
  const start = Date.now();
  let state = "ok";
  let reason = null;
  try {
    const late = new Promise((_, reject) => setTimeout(() => reject(new DOMException("", "TimeoutError")), TIMEOUT));
    const unable = await Promise.race([TESTS[key](), late]);
    if (typeof unable === "string") [state, reason] = ["unknown", unable];
    else if (key !== "internet" && services.internet.state === "down") test("internet", true); // it is back
    if (state === "ok" && Date.now() - start > SLOW) [state, reason] = ["slow", "It is taking long to answer."];
  } catch (err) {
    [state, reason] = [err.code === 429 ? "slow" : "down", reasonOf(err)];
    if (key === "internet") reason = "This computer is not connected to the internet.";
    else if ((await test("internet")).state === "down") [state, reason] = ["unknown", "Waiting for your internet."];
  }
  testedAt[key] = Date.now();
  const bad = state === "slow" || state === "down";
  services[key] = { key, state, reason, since: bad ? services[key].since ?? start : null };
  return services[key];
}

// If a site is known to be down. Asking also has it tested, so that it is noticed when it is back.
export function isDown(key) {
  const down = services[key].state === "down";
  if (down) test(key);
  return down;
}

// A failure of one of the sites: the error says which, and the site gets tested. `code` is the HTTP one.
export function failure(key, err, code) {
  test(key);
  return Object.assign(err, { service: key, ...(code && { code }) });
}
// fetch() for a site. Throws when it does not answer or has a problem.
export async function ask(key, url, options) {
  const res = await fetch(url, { signal: AbortSignal.timeout(15000), ...options }).catch((err) => {
    throw failure(key, err);
  });
  if (res.status === 403 || res.status >= 500) throw failure(key, new Error(`HTTP ${res.status}`), res.status);
  return res;
}

// What to tell the person about an error: { text, service }, with the service when it is down.
export async function explain(err) {
  if (!err.service) return { text: err.message };
  const now = await test(err.service);
  if (services.internet.state === "down") return { text: "You are not connected to the internet.", service: "internet" };
  if (now.state === "down") return { text: `${NAMES[err.service]} is not working right now.`, service: err.service };
  return { text: `${NAMES[err.service]} did not answer. Try again in a minute.` };
}
