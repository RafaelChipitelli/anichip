// Hash routes: #/ (search), #/anime/<id> (episodes), #/watch/<id>/<ep> (player).
const view = document.getElementById("view");
const titles = JSON.parse(localStorage.getItem("titles") ?? "{}"); // id -> title
const lastEp = JSON.parse(localStorage.getItem("lastEp") ?? "{}"); // id -> episode number
const originals = JSON.parse(localStorage.getItem("originals") ?? "{}"); // id -> title in the original language
const audio = JSON.parse(localStorage.getItem("audio") ?? "{}"); // id -> "dub" or "original", for the shows where it was chosen
const episodeCache = {};
let hls = null;

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

function remember(key, obj) {
  localStorage.setItem(key, JSON.stringify(obj));
}

async function api(path, options) {
  const res = await fetch(path, options);
  if (!res.ok) {
    const service = res.headers.get("X-Service"); // the one to blame, when one is down
    if (service) readHealth();
    throw Object.assign(new Error(await res.text()), { service });
  }
  return res.json();
}

function showError(err) {
  for (const p of view.querySelectorAll(".status")) if (p.textContent.endsWith("...")) p.remove(); // "Loading..."
  view.append(el("p", { className: "status error" }, ...explained(err)));
}
// An error with the way to the health page, when one of the sites is down.
const explained = (err) => [err.message, ...(err.service ? [" ", el("a", { href: "#/status", textContent: "See what is wrong" })] : [])];
function notifyError(err) {
  if (err.service) notify(err.message, false, () => { location.hash = "#/status"; }, "See what is wrong");
  else notify(err.message);
}

async function getEpisodes(id) {
  episodeCache[id] ??= await api(`/api/episodes?id=${encodeURIComponent(id)}`);
  return episodeCache[id];
}

// The titles on screen, in English or the original ones (in our letters), kept on each device.
const namesBox = document.getElementById("names");
namesBox.value = localStorage.getItem("names") === "original" ? "original" : "english";
namesBox.addEventListener("change", () => {
  localStorage.setItem("names", namesBox.value);
  route(view.querySelector("video")?.currentTime);
});
const pickName = (english, original) => (namesBox.value === "original" && original) || english;
// Of a show as it comes from the server, with the title on its own or only in meta.
const nameOf = ({ title, meta }) => pickName(title ?? meta?.title, meta?.romaji);
function rememberTitle(id, english, original) {
  titles[id] = english;
  if (original) originals[id] = original;
}

const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

const dayMonth = (date) => date.toLocaleDateString("en-US", { month: "long", day: "numeric" });
const airDate = (next) => dayMonth(new Date(next.airingAt * 1000));
function airsText({ airingAt }) {
  const date = new Date(airingAt * 1000);
  const days = Math.round((new Date(date).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86400000);
  const time = date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  if (days <= 0) return `Airs today at ${time}`;
  if (days === 1) return `Airs tomorrow at ${time}`;
  return `Airs ${days < 7 ? `${date.toLocaleDateString("en-US", { weekday: "long" })}, ` : ""}${dayMonth(date)}`;
}
function premiere({ year, month, day }) {
  if (!month) return year ? `Premieres in ${year}` : "No date yet";
  if (!day) return `Premieres in ${new Date(year, month - 1).toLocaleDateString("en-US", { month: "long" })}`;
  return `Premieres ${dayMonth(new Date(year, month - 1, day))}`;
}
// "2026-10-06" to "Oct 6, 2026".
const shortDate = (date) => new Date(`${date}T00:00`).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
const countEpisodes = (n) => `${n} episode${n === 1 ? "" : "s"}`;

// Line icons, 24 by 24.
const ICONS = {
  play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>',
  calendar: '<rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M4 10h16M8.5 3v4M15.5 3v4"/>',
  list: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><path d="M10 9.2v5.6l4.6-2.8z"/>',
  spark: '<path d="M12 3.5l2.1 6.4 6.4 2.1-6.4 2.1L12 20.5l-2.1-6.4L3.5 12l6.4-2.1z"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 7.6v.4"/>',
  star: '<path d="M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z"/>',
  check: '<path d="M5.5 12.5l4.2 4.2 8.8-9.4"/>',
  rate: '<path d="M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z" fill="currentColor"/>',
  pause: '<path d="M8.5 5.5v13M15.5 5.5v13"/>',
  drop: '<circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/>',
  // "trash", "rotate", "cut", "copy" and "clipboard" of Tabler Icons (MIT)
  trash: '<path d="M4 7h16M10 11v6M14 11v6M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2 -2l1 -12M9 7v-3a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v3"/>',
  restart: '<path d="M19.95 11a8 8 0 1 0 -.5 4m.5 5v-5h-5"/>',
  cut: '<circle cx="7" cy="17" r="3"/><circle cx="17" cy="17" r="3"/><path d="M9.15 14.85L18 4M6 4l8.85 10.85"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8v-2a2 2 0 0 0 -2 -2h-8a2 2 0 0 0 -2 2v8a2 2 0 0 0 2 2h2"/>',
  paste: '<path d="M9 5h-2a2 2 0 0 0 -2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-12a2 2 0 0 0 -2 -2h-2"/><rect x="9" y="3" width="6" height="4" rx="2"/>',
  left: '<path d="M14.5 5.5L8 12l6.5 6.5"/>',
  // "settings" of Tabler Icons (MIT)
  gear: '<path d="M10.325 4.317c.426 -1.756 2.924 -1.756 3.35 0a1.724 1.724 0 0 0 2.573 1.066c1.543 -.94 3.31 .826 2.37 2.37a1.724 1.724 0 0 0 1.065 2.572c1.756 .426 1.756 2.924 0 3.35a1.724 1.724 0 0 0 -1.066 2.573c.94 1.543 -.826 3.31 -2.37 2.37a1.724 1.724 0 0 0 -2.572 1.065c-.426 1.756 -2.924 1.756 -3.35 0a1.724 1.724 0 0 0 -2.573 -1.066c-1.543 .94 -3.31 -.826 -2.37 -2.37a1.724 1.724 0 0 0 -1.065 -2.572c-1.756 -.426 -1.756 -2.924 0 -3.35a1.724 1.724 0 0 0 1.066 -2.573c-.94 -1.543 .826 -3.31 2.37 -2.37c1 .608 2.296 .07 2.572 -1.065z"/><circle cx="12" cy="12" r="3"/>',
  right: '<path d="M9.5 5.5L16 12l-6.5 6.5"/>',
};
const icon = (name) => el("span", { className: "icon", innerHTML: `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>` });
const heading = (name, text, count) => el("h2", {}, icon(name), text, ...(count ? [el("small", { textContent: count })] : []));

// Each show brings the main color of its cover, and what is about it takes that tint.
const tinted = (node, meta) => {
  if (meta?.color) node.style.setProperty("--tint", meta.color);
  return node;
};
// Green for the well rated, red for the badly rated, like a win rate.
const score = (n) => el("span", { className: `score${n >= 75 ? " good" : n < 60 ? " bad" : ""}`, title: "Score on AniList" }, String(n), el("i", { textContent: "%" }));

function poster(href, title, image, note, rank) {
  const place = rank && (["1st", "2nd", "3rd"][rank - 1] ?? String(rank));
  return el("a", { className: `poster${isFavorite(showOf({ hash: href })) ? " fav" : ""}`, href },
    image ? el("img", { src: image, alt: "", loading: "lazy" }) : el("div", { className: "nocover", textContent: title }),
    ...(rank ? [el("span", { className: `rank r${rank}`, textContent: place })] : []),
    el("h3", { textContent: title }), el("small", { textContent: note }));
}
// Empty covers while a list loads.
const skeleton = () => el("div", { className: "posters", ariaHidden: true }, ...Array.from({ length: 12 }, () => el("div", { className: "poster bone" })));
// What a cover shows: link, title, picture and the line under it.
function seasonCard({ malId, meta }) {
  const note = meta.out === 0 ? premiere(meta.start)
    : meta.movie ? `Movie, ${meta.start.year}`
    : meta.next ? `Episode ${meta.next.episode} on ${airDate(meta.next)}`
    : [meta.total && countEpisodes(meta.total), (meta.season ?? meta.start)?.year].filter(Boolean).join(" · ");
  return [`#/show/${malId}`, nameOf({ meta }), meta.cover, note];
}
const seasonPoster = (show, rank) => poster(...seasonCard(show), rank);

// Shows side by side in one line, moved by the arrows, by dragging with the mouse, or by touch.
const rowPlaces = new Map(); // where each row was left, by page, for Back and for redraws
function posterRow(shows, card = seasonPoster) {
  const here = location.hash;
  const row = el("div", { className: "row-posters" }, ...shows.map((s) => card(s)));
  let goal = null; // where the arrows are heading, so quick clicks add up
  const move = (way) => {
    const step = row.children[1] ? row.children[1].offsetLeft - row.children[0].offsetLeft : row.clientWidth;
    const edges = 2 * row.children[0].offsetLeft; // a cover cut by the window comes whole next time
    const count = Math.max(1, Math.floor((row.clientWidth - edges + 12) / step));
    const most = row.scrollWidth - row.clientWidth;
    goal = Math.min(most, Math.max(0, (Math.round((goal ?? row.scrollLeft) / step) + way * count) * step));
    row.scrollTo({ left: goal, behavior: "smooth" });
  };
  row.addEventListener("scrollend", () => { goal = null; });
  const back = button("arrow left", "Previous shows", () => move(-1), icon("left"));
  const on = button("arrow right", "More shows", () => move(1), icon("right"));
  const update = () => {
    back.hidden = row.scrollLeft < 2;
    on.hidden = row.scrollLeft > row.scrollWidth - row.clientWidth - 2;
  };
  row.addEventListener("scroll", () => {
    rowPlaces.set(here, row.scrollLeft);
    update();
  });
  let placed = false;
  new ResizeObserver(() => { // the first call is when the row gets on screen
    if (!placed && row.clientWidth) {
      placed = true;
      row.scrollLeft = rowPlaces.get(here) ?? 0;
    }
    update();
  }).observe(row);

  // Touch scrolls by itself. With the mouse, a press that moves is a drag and not a click.
  let from = null;
  let dragged = false;
  row.addEventListener("dragstart", (e) => e.preventDefault());
  row.addEventListener("pointerdown", (e) => {
    dragged = false;
    if (e.pointerType === "mouse" && e.button === 0) from = { x: e.clientX, left: row.scrollLeft };
  });
  row.addEventListener("pointermove", (e) => {
    if (!from) return;
    if (!dragged && Math.abs(e.clientX - from.x) < 6) return;
    if (!dragged) row.setPointerCapture(e.pointerId);
    goal = null;
    dragged = true;
    row.scrollLeft = from.left - (e.clientX - from.x);
  });
  const stop = () => { from = null; };
  row.addEventListener("pointerup", stop);
  row.addEventListener("pointercancel", stop);
  row.addEventListener("pointerleave", stop);
  row.addEventListener("click", (e) => { if (dragged) e.preventDefault(); }, true);
  return el("div", { className: "slider" }, back, row, on);
}

// In the app's own window (window/anichip.cs) the header is also the title bar.
const host = window.chrome?.webview;
if (host) {
  const bar = document.getElementById("window");
  document.documentElement.classList.add("app");
  bar.hidden = false;
  bar.addEventListener("click", (e) => host.postMessage(e.target.closest("button").dataset.do));
  host.addEventListener("message", (e) => bar.classList.toggle("max", e.data === "maximized"));
  document.querySelector("header").addEventListener("mousedown", (e) => {
    if (e.button || e.target.closest("a, button, form, #update, #settings")) return;
    host.postMessage(e.detail === 2 ? "maximize" : "move");
  });
  const edge = el("div", { id: "edge" }); // the top border, to resize
  edge.addEventListener("pointerdown", () => host.postMessage("resize"));
  document.body.append(edge);
}

const searchForm = document.getElementById("search");
const onlyDubbed = () => /^#\/(dubbed|search\/[^/]*\/dub)$/.test(location.hash); // what is being looked at stays filtered
function goSearch() {
  closeSuggestions();
  const q = searchForm.q.value.trim();
  if (q.length < 2) return;
  const dub = onlyDubbed();
  const hash = `#/search/${encodeURIComponent(q)}${dub ? "/dub" : ""}`;
  if (hash === location.hash) return;
  location.hash = hash;
}

// The shows that fit what is being typed, under the search box. Enter still opens all the results.
const suggestBox = document.getElementById("suggest");
const SUGGESTED = 6;
let typing;
let asked = 0; // only the answer to the last letters typed is shown
let picked = -1; // the row chosen with the arrow keys
function closeSuggestions() {
  clearTimeout(typing);
  asked++;
  suggestBox.hidden = true;
  searchForm.q.ariaExpanded = "false";
  pick(-1);
}
function pick(n) {
  picked = n;
  [...suggestBox.children].forEach((row, i) => { row.ariaSelected = String(i === n); });
  searchForm.q.setAttribute("aria-activedescendant", suggestBox.children[n]?.id ?? "");
}
async function suggest() {
  const q = searchForm.q.value.trim();
  if (q.length < 2) return closeSuggestions();
  const turn = ++asked;
  const dub = onlyDubbed();
  const found = await api(`/api/search?q=${encodeURIComponent(q)}${dub ? "&dub" : ""}`).catch(() => []);
  if (turn !== asked) return;
  for (const r of found) if (r.id) rememberTitle(r.id, r.title, r.romaji);
  remember("titles", titles);
  remember("originals", originals);
  // "fri" is more likely the start of Frieren than a word inside another title.
  const starts = (r) => [r.title ?? r.meta.title, r.romaji ?? r.meta?.romaji].some((name) => name?.toLowerCase().startsWith(q.toLowerCase()));
  const best = [...found.filter(starts), ...found.filter((r) => !starts(r))].slice(0, SUGGESTED);
  const row = (href, ...children) => el("a", { href, role: "option", tabIndex: -1 }, ...children);
  suggestBox.replaceChildren(
    ...best.map((r) => {
      const [href, title, image, note] = r.id ? providerCard(r, dub) : seasonCard(r);
      return row(href, el("img", { src: image ?? "", alt: "" }), el("span", {}, el("b", { textContent: title }), el("small", { textContent: note })));
    }),
    row(`#/search/${encodeURIComponent(q)}${dub ? "/dub" : ""}`, found.length ? "See all results" : "Nothing found yet. Search anyway"));
  [...suggestBox.children].forEach((node, i) => { node.id = `suggest-${i}`; });
  suggestBox.hidden = false;
  searchForm.q.ariaExpanded = "true";
  pick(-1);
}
searchForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const row = suggestBox.hidden ? null : suggestBox.children[picked];
  if (row) row.click();
  else goSearch();
});
searchForm.q.addEventListener("input", () => { clearTimeout(typing); typing = setTimeout(suggest, 300); });
searchForm.q.addEventListener("keydown", (e) => {
  if (suggestBox.hidden) return;
  const count = suggestBox.children.length;
  if (e.key === "ArrowDown") pick((picked + 1) % count);
  else if (e.key === "ArrowUp") pick(picked <= 0 ? count - 1 : picked - 1);
  else if (e.key === "Escape") closeSuggestions();
  else return;
  e.preventDefault();
});
searchForm.q.addEventListener("focus", suggest);
searchForm.q.addEventListener("blur", closeSuggestions);
suggestBox.addEventListener("pointerdown", (e) => e.preventDefault()); // the box keeps the focus until the click
suggestBox.addEventListener("click", () => { closeSuggestions(); searchForm.q.blur(); });

// A show as the video site lists it, with how much of it has an English dub.
function providerCard(r, dub) {
  const dubNote = !r.dub ? "" : r.dub >= r.count ? "English dub" : `English dub up to ${r.dub}`;
  return [`#/anime/${r.id}${dub ? "/dub" : ""}`, pickName(r.title, r.romaji), r.cover,
    [r.count && countEpisodes(r.count), dubNote].filter(Boolean).join(" · ")];
}
const providerPoster = (r, dub) => poster(...providerCard(r, dub));

// With `dub`, only the shows with an English dub: #/search/<text>/dub
async function renderSearch(q, dub) {
  const here = location.hash;
  if (searchForm.q.value.trim() !== q) searchForm.q.value = q;
  const title = el("h1", { textContent: `Results for “${q}”` });
  const all = `#/search/${encodeURIComponent(q)}`;
  const head = el("div", { className: "head" }, title, el("div", { className: "tabs" },
    el("a", { href: all, className: dub ? "" : "on", textContent: "All" }), el("a", { href: `${all}/dub`, className: dub ? "on" : "", textContent: "English dub" })));
  view.className = "full";
  view.replaceChildren(el("section", {}, head, el("p", { className: "status", textContent: "Searching..." })));
  const found = await api(`/api/search?q=${encodeURIComponent(q)}${dub ? "&dub" : ""}`);
  if (location.hash !== here) return;
  // A search for a tag ("isekai") also offers everything under it.
  const words = q.toLowerCase();
  const names = await loadTags().catch(() => []);
  if (location.hash !== here) return;
  const matching = /^(vr)?mmo(rpg)?$/.test(words) ? ["Virtual World", "Video Games"]
    : names.filter((t) => t.toLowerCase().split(" ").some((_, i, all) => all.slice(i).join(" ").startsWith(words))).slice(0, 6);
  const tagLinks = words.length > 2 && matching.length
    ? [el("div", { className: "chips" }, "Browse by tag:", ...matching.map((t) => el("a", { className: "chip", href: browseHash({ year: "any", season: "any", tags: [t] }), textContent: t })))]
    : [];
  for (const r of found) if (r.id) rememberTitle(r.id, r.title, r.romaji);
  remember("titles", titles);
  remember("originals", originals);
  view.replaceChildren(el("section", {}, head, ...tagLinks, found.length
    ? el("div", { className: "panel" }, el("div", { className: "posters" }, ...found.map((r) => (r.id ? providerPoster(r, dub) : seasonPoster(r)))))
    : el("p", { className: "status", textContent: dub ? "Nothing with an English dub." : "Nothing found." })));
}

// Browse: #/season/<year>/<season>/<tags>, with "any" for a part left open and "upcoming" in
// place of the year for what has not premiered yet. A bare #/season is the current season.
const SEASONS = ["winter", "spring", "summer", "fall"];
const FIRST_YEAR = 1940; // the oldest season AniList has
const QUICK_TAGS = ["Action", "Adventure", "Comedy", "Drama", "Fantasy", "Romance", "Sci-Fi", "Slice of Life", "Isekai",
  "Reincarnation", "Virtual World", "Video Games", "Magic", "Super Power", "School", "Sports", "Mystery", "Horror"];
const capital = (text) => text[0].toUpperCase() + text.slice(1);

function seasonAt(offset) {
  const now = new Date();
  const start = new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3 + offset * 3, 1);
  return { year: String(start.getFullYear()), season: SEASONS[start.getMonth() / 3] };
}
const browseHash = ({ year, season, tags = [] }) =>
  `#/season/${year}/${season}${tags.length ? `/${tags.map(encodeURIComponent).join(",")}` : ""}`;
function browseQuery({ year, season, tags }, page) {
  const query = new URLSearchParams({ page });
  if (year === "upcoming") query.set("upcoming", 1);
  else if (year !== "any") query.set("year", year);
  if (season !== "any") query.set("season", season);
  for (const t of tags) query.append("tag", t);
  return query;
}
function browseTitle({ year, season }) {
  if (year === "upcoming") return "Upcoming";
  if (year === "any") return season === "any" ? "All time" : `Every ${season}`;
  return season === "any" ? year : `${capital(season)} ${year}`;
}

let tagNames = null;
const loadTags = async () => (tagNames ??= await api("/api/tags"));

// Lists already loaded, by address, so Back returns to the same place in a long one.
const browsed = new Map();

const select = (label, options, value, onChange) => {
  const s = el("select", { ariaLabel: label }, ...options.map(([v, text]) => el("option", { value: v, textContent: text })));
  s.value = value;
  s.addEventListener("change", () => onChange(s.value));
  return s;
};
async function renderBrowse(filter) {
  const here = location.hash;
  const go = (change) => { location.hash = browseHash({ ...filter, ...change }); };

  const same = (f) => f.year === filter.year && f.season === filter.season;
  const tabs = [["Previous", seasonAt(-1)], ["Current", seasonAt(0)], ["Next", seasonAt(1)],
    ["Upcoming", { year: "upcoming", season: "any" }], ["All time", { year: "any", season: "any" }]];
  const newest = new Date().getFullYear() + 2;
  const years = Array.from({ length: newest - FIRST_YEAR + 1 }, (_, i) => String(newest - i));
  const toggle = (t) => go({ tags: filter.tags.includes(t) ? filter.tags.filter((x) => x !== t) : [...filter.tags, t] });
  const chips = el("div", { className: "chips" }, ...[...new Set([...filter.tags, ...QUICK_TAGS])].map((t) => {
    const b = button(`chip${filter.tags.includes(t) ? " on" : ""}`, t, () => toggle(t), t);
    b.ariaPressed = filter.tags.includes(t);
    return b;
  }));
  const more = el("input", { type: "text", placeholder: "More tags...", ariaLabel: "Add another tag" });
  more.setAttribute("list", "tags");
  const options = el("datalist", { id: "tags" });
  loadTags().then((names) => options.append(...names.map((n) => el("option", { value: n })))).catch(() => {});
  more.addEventListener("input", () => {
    const name = tagNames?.find((t) => t.toLowerCase() === more.value.trim().toLowerCase());
    // A name can start a longer one ("School", "School Club"): wait for a pick or for Enter.
    if (name && !tagNames.some((t) => t !== name && t.startsWith(name))) toggle(name);
  });
  more.addEventListener("change", () => {
    const name = tagNames?.find((t) => t.toLowerCase() === more.value.trim().toLowerCase());
    if (name && location.hash === here) toggle(name);
  });

  const { parts, start } = posterPages((page) => browseQuery(filter, page),
    filter.year === "upcoming" ? "Nothing announced with these filters." : "No shows with these filters.");
  view.className = "full";
  view.replaceChildren(el("section", {},
    el("div", { className: "head" }, el("h1", { textContent: browseTitle(filter) }),
      el("div", { className: "tabs" }, ...tabs.map(([text, f]) => el("a", { href: browseHash({ ...f, tags: filter.tags }), className: same(f) ? "on" : "", textContent: text })))),
    el("div", { className: "filters" },
      select("Year", [["any", "Any year"], ["upcoming", "Upcoming"], ...years.map((y) => [y, y])], filter.year, (year) => go({ year })),
      select("Season", [["any", "Any season"], ...SEASONS.map((s) => [s, capital(s)])], filter.season, (season) => go({ season })),
      more, options,
      ...(filter.tags.length ? [button("clear", "Clear tags", () => go({ tags: [] }), "Clear tags")] : [])),
    chips, el("div", { className: "panel" }, ...parts)));
  start();
}

// A grid of shows from /api/browse that grows page by page. Call start() once it is on screen.
function posterPages(query, empty, ranked, source = "browse", card = seasonPoster) {
  const here = location.hash;
  const list = el("div", { className: "posters" });
  const status = el("p", { className: "status" });
  const moreButton = button("wide", "Show more", () => load(), "Show more");
  const known = browsed.get(here);
  const state = known && Date.now() - known.at < 30 * 60 * 1000 ? known : { shows: [], page: 0, more: true, scroll: 0, at: Date.now() };
  const draw = () => {
    list.replaceChildren(...state.shows.map((s, i) => card(s, ranked && i + 1)));
    status.textContent = state.shows.length ? "" : empty;
    moreButton.textContent = "Show more";
    moreButton.hidden = !state.more;
  };
  async function load() {
    status.textContent = state.shows.length ? "Loading..." : "";
    moreButton.hidden = true;
    if (!state.shows.length) list.replaceChildren(...skeleton().children);
    try {
      const { shows, more: rest } = await api(`/api/${source}?${query(state.page + 1)}`);
      state.shows.push(...shows);
      state.page++;
      state.more = rest;
      browsed.set(here, state);
      draw();
    } catch (err) {
      if (!state.shows.length) list.replaceChildren();
      status.replaceChildren(...explained(err));
      moreButton.textContent = "Try again";
      moreButton.hidden = false;
      setTimeout(() => location.hash === here && !moreButton.hidden && moreButton.isConnected && load(), 20000);
    }
  }
  list.addEventListener("click", () => { state.scroll = scrollY; });
  const start = () => {
    if (!state.page) return load();
    draw();
    scrollTo(0, state.scroll);
    state.scroll = 0;
  };
  return { parts: [list, status, moreButton], start };
}

function renderPopular() {
  const { parts, start } = posterPages((page) => new URLSearchParams({ trending: 1, page }), "Nothing here.", true);
  view.className = "full";
  view.replaceChildren(el("section", {}, el("div", { className: "head" }, el("h1", { textContent: "Popular right now" })), el("div", { className: "panel" }, ...parts)));
  start();
}

// Every show with an English dub.
function renderDubbed() {
  const { parts, start } = posterPages((page) => new URLSearchParams({ page }), "Nothing here.", false, "dubbed", (r) => providerPoster(r, true));
  view.className = "full";
  view.replaceChildren(el("section", {}, el("div", { className: "head" }, el("h1", { textContent: "Dubbed in English" })), el("div", { className: "panel" }, ...parts)));
  start();
}

// Episodes that just came out: #/latest/<days>
const PERIODS = [["1", "Last 24 hours"], ["7", "Last 7 days"], ["30", "Last 30 days"]];
function ago(seconds) {
  const hours = Math.floor((Date.now() / 1000 - seconds) / 3600);
  if (hours < 1) return "just now";
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}
function dayName(seconds) {
  const midnight = new Date().setHours(0, 0, 0, 0);
  const daysBack = Math.round((midnight - new Date(seconds * 1000).setHours(0, 0, 0, 0)) / 86400000);
  return ["Today", "Yesterday"][daysBack] ?? new Date(seconds * 1000).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
}

async function renderLatest(days) {
  const here = location.hash;
  const tabs = PERIODS.map(([n, text]) => el("a", { href: `#/latest/${n}`, className: n === days ? "on" : "", textContent: text }));
  const head = el("div", { className: "head" }, el("h1", { textContent: "Latest episodes" }), el("div", { className: "tabs" }, ...tabs));
  view.className = "full";
  const status = el("p", { className: "status" });
  const section = el("section", {}, head, el("div", { className: "panel" }, skeleton()));
  view.replaceChildren(section);
  const grid = (list) => el("div", { className: "posters" }, ...list.map((s) =>
    poster(`#/show/${s.malId}`, nameOf(s), s.meta.cover, `${s.count > 1 ? `${s.count} new, up to episode` : "Episode"} ${s.episode}, ${ago(s.airedAt)}`)));
  const draw = (all) => {
    // A saved list can be some hours old.
    const shows = all.filter((s) => s.airedAt > Date.now() / 1000 - days * 86400);
    // A week reads best day by day; the other two are one list.
    const byDay = Map.groupBy([...shows].sort((a, b) => b.airedAt - a.airedAt), (s) => dayName(s.airedAt));
    section.replaceChildren(head, ...(!shows.length ? [status]
      : days === "7" ? [...byDay].flatMap(([day, list]) => [el("div", { className: "panel" }, el("div", { className: "head" }, heading("calendar", day, list.length)), grid(shows.filter((s) => list.includes(s))))])
      : [el("div", { className: "panel" }, grid(shows))]));
  };
  // First the saved list, then the newest one if it differs.
  let shown = null;
  for (const query of [`days=${days}`, `days=${days}&fresh`]) {
    try {
      const shows = await api(`/api/latest?${query}`);
      if (location.hash !== here) return;
      if (JSON.stringify(shows) !== shown) draw(shows);
      shown = JSON.stringify(shows);
    } catch (err) {
      status.replaceChildren(...explained(err), " Trying again soon...");
      if (!shown) section.replaceChildren(head, status);
      setTimeout(() => location.hash === here && renderLatest(days), 20000);
      return;
    }
  }
  status.textContent = "No episodes in this time.";
}

// The settings open right under their button, wherever the header puts it.
const gear = document.getElementById("gear");
gear.append(icon("gear"));
document.getElementById("settings").addEventListener("click", (e) => { if (e.target.closest("a")) e.currentTarget.hidePopover(); });
document.getElementById("settings").addEventListener("beforetoggle", (e) => {
  e.target.style.top = `${gear.getBoundingClientRect().bottom + 8}px`;
});

const toast = document.getElementById("toast");
let toastTimer;
// With a show, it is a card of it: the cover, the name and under it what happened.
function notify(text, stay, act, label = "Undo", show) {
  const { cover, color } = show?.meta ?? {};
  toast.classList.toggle("card", Boolean(show));
  toast.style.setProperty("--tint", color ?? "#3a3a42");
  const said = show ? [...(cover ? [el("img", { src: cover, alt: "" })] : []), el("span", {}, el("b", { textContent: nameOf(show) }), el("small", { textContent: text }))] : [text];
  toast.replaceChildren(...said, ...(act ? [button("act", label, () => { toast.hidden = true; act(); }, label)] : []));
  toast.hidden = false;
  clearTimeout(toastTimer);
  if (!stay) toastTimer = setTimeout(() => { toast.hidden = true; }, act ? 9000 : 5000);
}

// The subtitle language, one choice for every show, kept on each device.
const LANGUAGES = ["English", "Portuguese (Brazil)", "Portuguese (Portugal)", "Spanish (Latin America)", "Spanish (Spain)",
  "French", "German", "Italian", "Arabic", "Chinese (Simplified)", "Chinese (Traditional)", "Indonesian", "Japanese",
  "Korean", "Malay", "Polish", "Russian", "Thai", "Turkish", "Vietnamese"];
const subsBox = document.getElementById("subs");
subsBox.append(...LANGUAGES.map((lang) => el("option", { value: lang, textContent: lang })));
subsBox.value = localStorage.getItem("subtitles") ?? "English";
if (!subsBox.value) subsBox.value = "English";
subsBox.addEventListener("change", () => {
  localStorage.setItem("subtitles", subsBox.value);
  if (location.hash.startsWith("#/watch/")) return route(view.querySelector("video")?.currentTime);
  notify(`Episodes will open with ${subsBox.value} subtitles.`);
});
// What to say when an episode does not have the chosen language, or null.
function missingSubtitles(lang) {
  const base = (name) => name?.split(" (")[0];
  if (lang === subsBox.value || (!lang && subsBox.value === "English")) return null;
  if (base(lang) === base(subsBox.value)) return `Only ${lang} subtitles for this episode.`;
  return `No ${base(subsBox.value)} subtitles for this episode${lang ? `, so they are in ${lang}` : ""}.`;
}

const wantsDub = (id) => audio[id] === "dub";
function setAudio(id, dub) {
  audio[id] = dub ? "dub" : "original";
  remember("audio", audio);
}
const noDub = (ep) => `Episode ${ep} has no English dub yet, so it is in the original audio.`;

// Opens an episode in mpv on the computer.
async function playInMpv(id, title, { ep, epId }, restart = false) {
  notify(`Opening episode ${ep}...`, true);
  try {
    const asked = { id, title, ep, epId, lang: subsBox.value, name: pickName(title, originals[id]), ...(wantsDub(id) && { dub: 1 }), ...(restart && { restart: 1 }) };
    const { start, lang, dub } = await api(`/api/play?${new URLSearchParams(asked)}`, { method: "POST" });
    notify((asked.dub && !dub ? noDub(ep) : null) ?? missingSubtitles(lang) ?? `Playing episode ${ep} in mpv${start ? ` from ${clock(start)}` : ""}.`);
  } catch (err) {
    notifyError(err);
  }
}

// Where to pick a show up: the episode it stopped in, or the one after the last watched.
function upNext({ last, eps, meta }) {
  const at = (ep, rec) => ({ ep, time: rec?.time ?? 0, part: rec?.time ? rec.time / rec.duration : 0 });
  if (eps[last] && !eps[last].done) return at(Number(last), eps[last]);
  const ep = last === null ? 1 : Math.floor(Number(last)) + 1;
  if (meta?.out != null && ep > meta.out) return null;
  return at(ep, eps[ep]?.done ? null : eps[ep]);
}

const toContinue = (list, { last, eps }) => {
  const at = list.findIndex((e) => e.ep === last);
  return list[eps[last]?.done ? at + 1 : Math.max(at, 0)];
};
async function continueShow(id, show) {
  const { title, meta } = show;
  try {
    rememberTitle(id, title, meta?.romaji);
    notify("Opening...", true);
    // The page may still show the place from before another device went on.
    const now = (await api("/api/progress?synced")).shows[id] ?? show;
    let target = toContinue(await getEpisodes(id), now);
    if (!target) { // it may be out since the list was asked for
      delete episodeCache[id];
      target = toContinue(await getEpisodes(id), now);
    }
    if (!target) return notify("The next episode is not available yet.");
    await playInMpv(id, title, target);
  } catch (err) {
    notifyError(err);
  }
}

const cover = (show, className = "") => show.meta?.cover
  ? el("img", { className, src: show.meta.cover, alt: "" })
  : el("div", { className: `${className} nocover`, textContent: nameOf(show) });
const bar = ({ part }) => {
  const fill = el("i");
  fill.style.width = `${part * 100}%`;
  return el("div", { className: "bar" }, fill);
};

const button = (className, label, onClick, ...children) => {
  const b = el("button", { className, ariaLabel: label }, ...children);
  b.addEventListener("click", onClick);
  return b;
};
const progressText = (next) => (next.time ? `stopped at ${clock(next.time)}` : "not started");
const episodeOf = (next, meta) => `Episode ${next.ep}${meta?.total ? ` of ${meta.total}` : ""}`;

// The banner on top of the home and of each show's page. `next` is null with nothing to play.
function hero(show, line, next, ...actions) {
  const { meta, eps } = show;
  const art = meta?.banner ?? meta?.cover;
  const watched = Object.values(eps).filter((e) => e.done).length;
  const stat = (label, ...value) => el("div", {}, el("small", { textContent: label }), el("strong", {}, ...value));
  const stats = [
    ...(meta?.score ? [stat("Score", score(meta.score))] : []),
    ...(show.rate ? [el("div", {}, el("small", { textContent: "Your score" }), button("rate", show.rate.score ? `Your score: ${show.rate.score}. Change it` : "Give a score", show.rate.open, icon(show.rate.score ? "rate" : "star"), show.rate.score ? String(show.rate.score) : "Rate"))] : []),
    ...(watched ? [stat("Watched", String(watched), ...(meta?.total ? [el("i", { textContent: ` / ${meta.total}` })] : []))] : []),
    ...(meta?.next ? [stat(`Episode ${meta.next.episode}`, airsText(meta.next).replace("Airs ", "").replace(/^./, (x) => x.toUpperCase()))] : []),
  ];
  const pill = (text, filter) => el("a", { href: browseHash({ year: "any", season: "any", tags: [], ...filter }), textContent: text });
  const year = meta?.season?.year ?? meta?.start?.year;
  const season = meta?.season?.season;
  const pills = [
    ...(year ? [pill(season ? `${capital(season)} ${year}` : String(year), { year, ...(season && { season }) })] : []),
    ...(meta?.genres ?? []).slice(0, 4).map((g) => pill(g, { tags: [g] })),
  ];
  return tinted(el("div", { className: "hero" },
    ...(art && !show.noArt ? [el("img", { className: meta.banner ? "art" : "art blur", src: art, alt: "" })] : []),
    el("div", { className: "who" }, cover(show, "cover"),
      el("div", {}, el("h1", { textContent: nameOf(show) }),
        ...(pills.length ? [el("div", { className: "pills" }, ...pills)] : []),
        el("p", { textContent: line }), ...(actions.length ? [el("div", { className: "row" }, ...actions)] : [])),
      ...(stats.length ? [el("div", { className: "stats" }, ...stats)] : [])),
    ...(next?.time ? [bar(next)] : [])), meta);
}
// The top of the home: one banner after the other, each with its own art changing behind it.
// slides: [{ show, node }], where node is the hero() of the show. `more` is a promise of others,
// which join at the end.
const ART_TIME = 40000;
function stage(slides, more) {
  const box = el("div", { className: "stage" }, ...slides.map((s) => s.node));
  let dots = [];
  // The whole left and right sides go back and forward, not only their arrows.
  const turn = (by) => { go((on + by + slides.length) % slides.length); restart(); };
  const sides = [button("side left", "Previous show", () => turn(-1), icon("left")), button("side right", "Next show", () => turn(1), icon("right"))];
  function drawDots() {
    dots = slides.map((s, i) => button("dot", nameOf(s.show), () => { go(i); restart(); }));
    box.querySelector(".dots")?.remove();
    if (dots.length > 1) box.append(...sides, el("div", { className: "dots" }, ...dots));
  }

  const load = (s) => (s.arts ??= (s.show.malId ? api(`/api/backdrops?malId=${s.show.malId}`) : Promise.resolve([])).catch(() => []).then((arts) => {
    const { banner, cover: poster } = s.show.meta ?? {};
    if (arts.length < 2 && banner) arts.push(banner); // a narrow strip, so only when there is little else
    return arts.length ? arts : [poster].filter(Boolean);
  }));
  // Takes the art of a show away and then brings the next, once it is ready to be drawn. The two
  // are never on screen together.
  async function change(s) {
    const arts = await load(s);
    if (!arts.length || (arts.length === 1 && s.node.querySelector(".art"))) return;
    s.at = ((s.at ?? -1) + 1) % arts.length;
    const url = arts[s.at];
    const img = el("img", { className: url === s.show.meta?.cover ? "art blur" : "art", src: url, alt: "" });
    try { await img.decode(); } catch { return; }
    const old = s.node.querySelectorAll(".art");
    if (old.length) {
      old.forEach((o) => o.classList.add("out"));
      await wait(400);
      old.forEach((o) => o.remove());
    }
    s.node.querySelector(".who").before(img);
  }

  let on = -1;
  function go(i) {
    const last = slides[on];
    on = i;
    // Out of sight, the show that left gets another art for its next turn.
    if (last && last !== slides[i]) setTimeout(() => { if (slides[on] !== last) change(last); }, 1000);
    light();
    if (!slides[i].node.querySelector(".art")) change(slides[i]);
    for (const by of [1, slides.length - 1]) { // the ones on each side, ready when their turn comes
      const near = slides[(i + by) % slides.length];
      if (near !== slides[i] && !near.node.querySelector(".art")) change(near);
    }
  }
  function light() {
    const i = on;
    slides.forEach((s, n) => { s.node.classList.toggle("on", n === i); s.node.inert = n !== i; });
    dots.forEach((d, n) => d.classList.toggle("on", n === i));
  }
  function tick() {
    if (!box.isConnected) return clearInterval(timer);
    if (document.hidden) return;
    const s = slides[on];
    // Someone about to press a button must not find another show under the mouse.
    const busy = s.node.querySelector(".who").matches(":hover, :focus-within");
    if (slides.length > 1 && !busy) go((on + 1) % slides.length);
    else change(s);
  }
  let timer;
  const restart = () => {
    clearInterval(timer);
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) timer = setInterval(tick, ART_TIME);
  };
  drawDots();
  go(0);
  restart();
  more?.then((extra) => {
    if (!extra.length || !box.isConnected) return;
    slides.push(...extra);
    box.append(...extra.map((s) => s.node));
    drawDots();
    light();
    if (!slides[on + 1]?.node.querySelector(".art") && slides[on + 1]) change(slides[on + 1]);
  });
  return box;
}
// A show the person does not watch yet, with the reason why it is there.
function newSlide({ malId, meta }, reason) {
  const show = { malId, meta, title: meta.title, eps: {} };
  const facts = [reason, meta.total && !meta.movie ? countEpisodes(meta.total) : ""].filter(Boolean).join(" · ");
  const open = button("primary", `See ${nameOf(show)}`, () => { location.hash = `#/show/${malId}`; }, icon("play"), meta.movie ? "See movie" : "See episodes");
  return { show, node: about(hero({ ...show, noArt: true }, facts, null, open), { malId }) };
}
const sameShow = (a, b) => a.malId === b.malId || a.title.startsWith(b.title) || b.title.startsWith(a.title); // or a season of it
// What everybody is watching these days, without the shows in `known` ([{ malId, title }]).
async function popularSlides(count, known = []) {
  const { shows } = await api(`/api/browse?${new URLSearchParams({ trending: true, page: 1 })}`);
  const top = [];
  for (const { malId, meta } of shows) { // one season of each
    const show = { malId, meta, title: meta.title };
    if (!top.some((t) => sameShow(t, show))) top.push(show);
  }
  return top.map((show, i) => ({ show, rank: i + 1 })).filter(({ show }) => !known.some((k) => sameShow(k, show)))
    .slice(0, count).map(({ show, rank }) => newSlide(show, `#${rank} popular right now`));
}
// What comes after the shows being watched: some like them and some popular, in turns.
async function discoverSlides(shows, count) {
  const known = Object.values(shows).map(({ malId, title }) => ({ malId, title }));
  const alike = (await api("/api/recommended").catch(() => [])).slice(0, count - 2);
  known.push(...alike.map(({ malId, meta }) => ({ malId, title: meta.title })));
  const popular = await popularSlides(count - alike.length, known).catch(() => []);
  const like = alike.map((s) => newSlide(s, `Because you watch ${nameOf(s.because)}`));
  return Array.from({ length: count }, (_, i) => [like[i], popular[i]]).flat().filter(Boolean);
}

function playButton(id, show, next) {
  const text = `${next.time ? "Continue" : "Watch"} episode ${next.ep}${next.time ? ` from ${clock(next.time)}` : ""}`;
  return button("primary", text, () => continueShow(id, show), icon("play"), text);
}

// A show in Continue watching: one with an episode to play, or up to date and waiting for the next.
function showCard([id, show, next]) {
  const href = `#/anime/${id}`;
  const { meta } = show;
  const art = meta?.banner ? [el("img", { className: "art", src: meta.banner, alt: "", loading: "lazy" })] : [];
  const name = el("h3", {}, el("a", { href, textContent: nameOf(show) }));
  const star = isFavorite({ id, malId: show.malId }) ? " fav" : "";
  if (!next) {
    return tinted(el("article", { className: star, show: { id } }, ...art, el("a", { className: "pic", href, ariaLabel: nameOf(show) }, cover(show)),
      el("div", {}, name, el("small", { textContent: `Up to date. Episode ${meta.next.episode}:` }), el("strong", { textContent: airsText(meta.next) }))), meta);
  }
  const verb = `${next.time ? "Continue" : "Watch"} ${nameOf(show)}`;
  // The play button covers the whole card (see .go in style.css), except the name, which opens the show.
  return tinted(el("article", { className: `ready${star}`, show: { id } }, ...art,
    el("div", { className: "pic" }, cover(show)),
    el("div", {}, name, el("strong", { textContent: episodeOf(next, meta) }),
      el("small", { textContent: next.time ? `Stopped at ${clock(next.time)}` : "Ready to watch" }),
      ...(next.time ? [bar(next)] : [])),
    button("go", verb, () => continueShow(id, show), icon("play"))), meta);
}

// The history and the favorites, as the server last sent them.
let shelf = { mpv: false, shows: {}, favorites: [], notes: {} };
function shelve({ mpv, shows, favorites, notes }) {
  shelf = { mpv, shows, favorites, notes };
  document.querySelectorAll(".poster[href], .cards article").forEach((n) => n.classList.toggle("fav", isFavorite(showOf(n))));
}
// The show something on screen is about: { id, malId, title, mine }, where mine is its history.
// A cover tells it by where its link goes, the rest has it in `show`.
const about = (node, show) => Object.assign(node, { show });
function showOf(node) {
  const [, kind, key] = node.hash?.match(/^#\/(show|anime)\/([^/]+)/) ?? [];
  const show = node.show ?? (kind === "show" ? { malId: Number(key) } : { id: key && decodeURIComponent(key) });
  const [id, mine] = Object.entries(shelf.shows).find(([i, s]) => i === show.id || (show.malId && s.malId === show.malId)) ?? [show.id];
  return { title: mine?.title ?? titles[id], ...show, id, malId: show.malId ?? mine?.malId, mine };
}
function isFavorite({ id, malId }) {
  return shelf.favorites.some((f) => (malId && f.malId === malId) || (id && f.id === id));
}

// What the person said of a show (notes.mjs): { state, score }. Watching it after that is enough to go on with it.
function noteOf({ id, malId }, mine) {
  const said = shelf.notes[malId] ?? shelf.notes[id] ?? {};
  return { state: mine && said.stateAt >= mine.updatedAt ? said.state : null, score: said.score ?? null };
}
const STATES = { paused: "Paused", dropped: "Dropped" };
const isFinished = ({ eps, meta }) => Boolean(meta?.total) && Object.values(eps).filter((e) => e.done).length >= meta.total;
async function setState({ id, malId, mine }, state) {
  const was = noteOf({ id, malId }, mine).state;
  const say = (to) => change("/api/note", { ...(id && { id }), ...(malId && { malId }), state: to ?? "" });
  if (!(await say(state))) return;
  notify(state ? STATES[state] : `Not ${was} anymore`, false, () => say(was), "Undo", mine);
}

// The score from 1 to 10, as ten stars.
const SCORES = ["Appalling", "Horrible", "Very bad", "Bad", "Average", "Fine", "Good", "Very good", "Great", "Masterpiece"]; // the words of MyAnimeList
const rateBox = el("dialog", { id: "rate" });
document.body.append(rateBox);
rateBox.addEventListener("click", (e) => { if (e.target === rateBox) rateBox.close(); }); // outside of it
function rate(show) {
  const { id, malId, mine, title } = show;
  const { score: now } = noteOf(show, mine);
  const give = async (n) => {
    rateBox.close();
    if (await change("/api/note", { ...(id && { id }), ...(malId && { malId }), score: n })) notify(n ? `Your score: ${n} / 10` : "Score removed", false, null, "", look);
  };
  const meta = mine?.meta ?? (opened?.show.malId === malId ? opened?.show.meta : null);
  const look = mine ?? { title, meta };
  const big = el("strong");
  const word = el("p");
  const stars = SCORES.map((text, i) => button("", `${i + 1} out of 10, ${text}`, () => {}, icon("rate")));
  const draw = (n) => {
    stars.forEach((b, i) => b.classList.toggle("on", i < n));
    big.style.visibility = n ? "" : "hidden";
    big.replaceChildren(String(n ?? 0), el("small", { textContent: "/ 10" }));
    word.textContent = n ? SCORES[n - 1] : "Choose from 1 to 10";
  };
  const row = el("div", { className: "ten" }, ...stars);
  // A finger slides over the stars, and the one where it is lifted counts.
  const at = ({ clientX }) => {
    const { left, width } = row.getBoundingClientRect();
    return Math.min(10, Math.max(1, Math.ceil(((clientX - left) / width) * 10)));
  };
  let from = null;
  row.addEventListener("pointerdown", (e) => { from = e.clientX; draw(at(e)); });
  row.addEventListener("pointermove", (e) => draw(at(e)));
  row.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") draw(now); });
  row.addEventListener("pointerup", (e) => { if (e.pointerType !== "mouse" && from !== null) give(at(e)); });
  row.addEventListener("touchend", (e) => e.preventDefault()); // or the tap would also reach what the panel was over
  row.addEventListener("click", (e) => { if (rateBox.open) give(e.detail ? at(e) : stars.indexOf(e.target.closest("button")) + 1); });
  row.addEventListener("focusin", (e) => { if (from === null) draw(stars.indexOf(e.target) + 1); });
  row.addEventListener("keydown", (e) => {
    const way = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (!way) return;
    e.preventDefault();
    stars[Math.min(9, Math.max(0, stars.indexOf(document.activeElement) + way))].focus();
  });
  const art = meta?.banner ?? meta?.cover;
  tinted(rateBox, meta).replaceChildren(
    ...(art ? [el("img", { className: "art", src: art, alt: "" })] : []),
    el("div", { className: "now" }, cover(look, "cover"),
      el("div", {}, el("h2", { textContent: nameOf(look) }), word, ...(now ? [button("remove", "Remove score", () => give(0), "Remove score")] : [])), big),
    row);
  rateBox.showModal();
  stars[(now ?? 1) - 1].focus({ preventScroll: true });
  draw(now);
}
// What the menus of a show and of its episodes have in common.
function noteItems(show) {
  const { mine } = show;
  const { state, score: given } = noteOf(show, mine);
  if (!mine && !given) return [];
  const can = mine && (state || !isFinished(mine));
  return [
    ["rate", given ? `Your score: ${given}` : "Give a score", () => rate(show)],
    ...(can ? [null] : []),
    ...(can && state ? [["play", "Resume", () => setState(show, null)]] : []),
    ...(can && state !== "paused" ? [["pause", "Pause", () => setState(show, "paused")]] : []),
    ...(can && state !== "dropped" ? [["drop", "Drop", () => setState(show, "dropped")]] : []),
  ];
}

const ABOUT_HISTORY = /^(#\/?$|$|#\/(anime|show)\/|#\/stats$)/; // the pages to draw again when it changes
// Changes something and shows how things are after it.
async function change(path, params) {
  try {
    await api(`${path}?${new URLSearchParams(params)}`, { method: "POST" });
    if (ABOUT_HISTORY.test(location.hash)) await route();
    else shelve(await api("/api/progress"));
    return true;
  } catch (err) {
    notifyError(err);
    return false;
  }
}
// Marking an episode marks the ones before it too, so that can be taken back.
async function markEpisode(id, title, ep, done) {
  const count = () => Object.values(shelf.shows[id]?.eps ?? {}).filter((e) => e.done).length;
  const before = count();
  if (!(await change("/api/mark", { id, title, ep, done }))) return;
  const by = count() - before;
  if (Math.abs(by) > 1) notify(by > 0 ? `${by} episodes marked as watched` : `${-by} episodes not watched anymore`, false, () => change("/api/unmark", {}), "Undo", shelf.shows[id] ?? { title });
}
async function forgetShow(id, show) {
  if (await change("/api/forget", { id })) notify("Out of your history", false, () => change("/api/restore", { id }), "Undo", show);
}
async function setFavorite({ id, malId, title }, on) {
  const asked = { on, ...(id && { id }), ...(malId && { malId }), ...(title && { title }) };
  try {
    const favorites = await api(`/api/favorite?${new URLSearchParams(asked)}`, { method: "POST" });
    shelve({ ...shelf, favorites });
    drawFavorites();
    notify(on ? "Added to favorites." : "Removed from favorites.");
  } catch (err) {
    notifyError(err);
  }
}
// The row of favorites on the home, when it is there.
function drawFavorites() {
  const box = document.getElementById("favorites");
  if (!box) return;
  box.hidden = !shelf.favorites.length;
  const card = (f) => (f.meta ? seasonPoster(f) : poster(`#/anime/${f.id}`, nameOf(f), null, ""));
  box.replaceChildren(...(box.hidden ? [] : [el("div", { className: "head" }, heading("star", "Favorites", shelf.favorites.length)), posterRow(shelf.favorites, card)]));
}

// The menu of the right button. Items are [icon, text, what it does], null for a line between them,
// and an item that does nothing is there but cannot be chosen.
const menu = el("div", { id: "menu", popover: "auto", role: "menu" });
document.body.append(menu);
function showMenu(items) {
  const show = showOf(items);
  const { id, mine } = show;
  const next = mine && upNext(mine);
  const href = id ? `#/anime/${id}` : `#/show/${show.malId}`;
  const go = (hash) => () => { location.hash = hash; };
  const star = isFavorite(show);
  const here = opened?.hash === location.hash && items.matches(".hero");
  return [
    ...(next ? [["play", `${next.time ? "Continue" : "Watch"} episode ${next.ep}`, () => continueShow(id, mine)]] : []),
    ...(here ? [] : mine ? [["list", "All episodes", go(href)]] : [["play", "Open", go(items.hash ?? href)]]),
    ...(next ? [["check", `Mark episode ${next.ep} as watched`, () => markEpisode(id, mine.title, next.ep, true)]] : []),
    ["star", star ? "Remove from favorites" : "Add to favorites", () => setFavorite(show, !star)],
    ...noteItems(show),
    ...(mine ? [...(isFinished(mine) ? [null] : []), ["trash", "Remove from history", () => forgetShow(id, mine)]] : []),
  ];
}
function textMenu(input) {
  const some = input.selectionStart !== input.selectionEnd;
  const run = (command, text) => { input.focus(); document.execCommand(command, false, text); };
  return [
    ["cut", "Cut", some && (() => run("cut"))],
    ["copy", "Copy", some && (() => run("copy"))],
    ["paste", "Paste", () => navigator.clipboard.readText().then((text) => text && run("insertText", text), () => notify("Press Ctrl+V to paste."))],
  ];
}
document.addEventListener("contextmenu", (e) => {
  if (!shelf.mpv) return; // the phone keeps its own
  e.preventDefault();
  if (menu.contains(e.target)) return;
  const input = e.target.closest('input:not([type="checkbox"], [type="number"])');
  const on = e.target.closest('.tile, .cards article, .hero, a[href^="#/show/"], a[href^="#/anime/"]');
  const items = input ? textMenu(input) : on?.matches(".tile") ? on.menu : on && showMenu(on);
  menu.hidePopover();
  if (!items) return;
  menu.replaceChildren(...items.map((item) => {
    if (!item) return el("hr");
    const [name, text, run] = item;
    const b = button(name, text, () => { menu.hidePopover(); run(); }, icon(name), text);
    return Object.assign(b, { role: "menuitem", disabled: !run });
  }));
  menu.showPopover();
  // At the mouse, or under what has the focus when it was the keyboard, and always whole on screen.
  const box = e.target.getBoundingClientRect();
  const [x, y] = e.button === 2 ? [e.clientX, e.clientY] : [box.left + 12, box.top + Math.min(box.height, 40)];
  menu.style.left = `${Math.min(x, innerWidth - menu.offsetWidth - 8)}px`;
  menu.style.top = `${y + menu.offsetHeight + 8 > innerHeight ? Math.max(8, y - menu.offsetHeight) : y}px`;
  menu.tabIndex = -1;
  menu.focus();
});
menu.addEventListener("keydown", (e) => {
  const way = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (e.key === "Tab") menu.hidePopover();
  if (!way) return;
  e.preventDefault();
  const all = [...menu.querySelectorAll("button:not(:disabled)")];
  const at = all.indexOf(document.activeElement);
  all[at < 0 ? (way > 0 ? 0 : all.length - 1) : (at + way + all.length) % all.length].focus();
});
// A click outside only closes the menu: it must not play what is under it.
let closing = false;
document.addEventListener("pointerdown", (e) => {
  closing = menu.matches(":popover-open") && !menu.contains(e.target) && e.button === 0;
  if (closing) menu.hidePopover();
}, true);
document.addEventListener("click", (e) => {
  if (!closing) return;
  closing = false;
  e.preventDefault();
  e.stopPropagation();
}, true);
for (const gone of ["scroll", "resize", "blur", "hashchange"]) window.addEventListener(gone, () => menu.hidePopover());

// What the page on screen was drawn from, to tell when it is out of date.
let drawnState = null;
const watchedState = ({ shows, notes }) => JSON.stringify([notes, Object.entries(shows).map(([id, s]) => [id, s.last, s.eps, s.meta && [s.meta.out, s.meta.next]])]);
// Asks for the newest history, and draws the page again when it is not what it was drawn from.
async function catchUp() {
  const here = location.hash;
  const now = await api("/api/library").catch(() => null);
  if (!now || location.hash !== here) return;
  const state = watchedState(now);
  if (state !== drawnState) {
    drawnState = state;
    route();
  } else if (JSON.stringify(now.favorites) !== JSON.stringify(shelf.favorites)) {
    shelve(now);
    drawFavorites();
  }
}

async function renderHome() {
  const here = location.hash;
  const library = await api("/api/library?now"); // what is known is drawn first; see catchUp() above
  if (location.hash !== here) return;
  const { mpv, canImport, shows } = library;
  shelve(library);
  drawnState = watchedState(library);
  view.className = "full";
  // The one on screen stays while the page is drawn again, or the page would get shorter and jump.
  const recent = document.getElementById("recent") ?? el("section", { id: "recent", className: "panel", hidden: true });
  if (mpv) {
    // Everything not finished, the last watched on top. Below it come the shows with an episode
    // to play, then the ones up to date, the soonest to air first.
    const airsAt = ([, show, next]) => (next ? 0 : show.meta.next.airingAt);
    const watching = Object.entries(shows).filter(([id, show]) => !noteOf({ id, malId: show.malId }, show).state)
      .map(([id, show]) => [id, show, upNext(show)])
      .filter(([, show, next]) => next || show.meta?.next)
      .sort((a, b) => b[1].updatedAt - a[1].updatedAt);
    // The top takes turns between the last two and new ones to discover. All of them stay in the
    // list too, to be found without waiting for their turn.
    const slides = watching.slice(0, 2).map(([id, show, next]) => {
      const line = next ? `${episodeOf(next, show.meta)}, ${progressText(next)}` : `Up to date. Episode ${show.meta.next.episode}: ${airsText(show.meta.next)}`;
      return { show, node: about(hero({ ...show, noArt: true }, line, next, ...(next ? [playButton(id, show, next)] : []), el("a", { href: `#/anime/${id}`, textContent: "All episodes", className: "button" })), { id }) };
    });
    const rest = [...watching];
    rest.sort((a, b) => airsAt(a) - airsAt(b));
    const top = [];
    const more = slides.length ? discoverSlides(shows, 6 - slides.length) : null;
    if (!slides.length) {
      if (!view.children.length) view.append(skeleton());
      slides.push(...await popularSlides(5).catch(() => []));
      if (location.hash !== here) return;
    }
    if (slides.length) top.push(stage(slides, more));
    if (rest.length || !slides.length) {
      top.push(el("section", { className: "panel" }, el("div", { className: "head" }, heading("clock", "Continue watching", rest.length)),
        rest.length ? el("div", { className: "cards going" }, ...rest.map(showCard)) : el("p", { className: "status", textContent: "Nothing to continue. Search for a show to start." })));
    }
    top.push(el("section", { id: "favorites", className: "panel", hidden: true }));
    // Importing is only useful before there is a list, so nothing else links to it.
    if (canImport && !Object.keys(shows).length) top.push(el("section", {}, el("a", { href: "#/import", className: "more", textContent: "Import from MyAnimeList and ani-cli" })));
    view.replaceChildren(...top, recent);
    drawFavorites();
  } else {
    // The phone plays in the browser and keeps its own history.
    const ids = Object.keys(lastEp).filter((id) => titles[id]);
    view.replaceChildren(el("section", { className: "panel" }, el("div", { className: "head" }, heading("clock", "Continue watching")), ids.length
      ? el("ul", { className: "list" }, ...ids.map((id) => el("li", {}, el("a", { href: `#/anime/${id}` }, pickName(titles[id], originals[id]), el("small", { textContent: `Last: episode ${lastEp[id]}` })))))
      : el("p", { className: "status", textContent: "Search for a show to start." })), recent);
  }
  if (mpv) catchUp();
  // Comes from AniList, so the rest of the page does not wait for it.
  const season = await api(`/api/browse?${browseQuery({ ...seasonAt(0), tags: [] }, 1)}`).catch(() => null);
  if (!season?.shows.length) return;
  const series = season.shows.filter((s) => !s.meta.movie);
  // First with the saved list of episodes, then with the newest one if it differs.
  let drawn = null;
  for (const query of ["days=7", "days=7&fresh"]) {
    const episodes = await api(`/api/latest?${query}`).catch(() => []);
    if (location.hash !== here) return;
    const shows = newestFirst(series, episodes);
    if (JSON.stringify(shows) === drawn || (drawn && !episodes.length)) return;
    drawn = JSON.stringify(shows);
    recent.hidden = false;
    recent.replaceChildren(
      el("div", { className: "head" }, heading("calendar", "This season"), el("a", { href: "#/season", className: "more", textContent: "See all" })),
      posterRow(shows, ({ aired, ...s }) => {
        const [href, title, cover, note] = seasonCard(s);
        return poster(href, title, cover, aired ? `Episode ${aired.episode}, ${ago(aired.airedAt)}` : note);
      }));
  }
}

// The shows with an episode in the last week, the newest on top; then the ones between episodes or
// finished; then the ones yet to premiere, the soonest first.
function newestFirst(shows, episodes) {
  const aired = new Map(episodes.map((s) => [s.malId, { episode: s.episode, airedAt: s.airedAt }]));
  // By the date written under the cover; without a day it goes after the ones of that month.
  const premieres = ({ meta: { start } }) => (start?.year ? start.year * 10000 + (start.month ?? 12) * 100 + (start.day ?? 32) : 99999999);
  const group = (s) => (s.aired ? 0 : s.meta.out === 0 ? 2 : 1);
  return shows.map((s) => ({ ...s, aired: aired.get(s.malId) })).sort((a, b) => group(a) - group(b)
    || (a.aired ? b.aired.airedAt - a.aired.airedAt : a.meta.out === 0 ? premieres(a) - premieres(b) : 0));
}

// The pages of a show on the sites about anime, as their icons. Only MyAnimeList has the id we have;
// the others are looked up on the click.
const SITES = { myanimelist: ["MyAnimeList", "svg"], anilist: ["AniList", "svg"], livechart: ["LiveChart", "png"], kitsu: ["Kitsu", "svg"] };
function siteLinks(malId, title) {
  const mal = `https://myanimelist.net/anime/${malId}`;
  return el("div", { className: "sites" }, ...Object.entries(SITES).map(([key, [name, type]]) => {
    const a = el("a", { href: mal, target: "_blank", rel: "noopener", title: name, ariaLabel: `${title} on ${name}` }, el("img", { src: `/sites/${key}.${type}`, alt: "" }));
    if (key !== "myanimelist") {
      a.addEventListener("click", async (e) => {
        e.preventDefault();
        const found = await api(`/api/links?${new URLSearchParams({ malId, title })}`).catch(() => null);
        if (found) window.open(found[key], "_blank", "noopener");
      });
    }
    return a;
  }));
}

// Everything in the history in numbers, and each show with what was watched of it.
const MINUTES = 24; // of an episode, while nobody says how long it is
const hours = (seconds) => {
  const minutes = Math.round(seconds / 60);
  return [minutes >= 60 && `${Math.floor(minutes / 60).toLocaleString("en-US")} h`, (minutes < 60 || (minutes < 6000 && minutes % 60)) && `${minutes % 60} min`].filter(Boolean).join(" ");
};
// What of it is on screen: one of GROUPS or "", and a score, "none" or "best" (all with one, the best first).
const GROUPS = { watching: "Watching", finished: "Finished", ...STATES };
const only = { group: "", score: "" };
async function renderStats() {
  const here = location.hash;
  if (!view.querySelector(".numbers")) view.replaceChildren(el("p", { className: "status", textContent: "Loading..." }));
  const library = await api("/api/library");
  if (location.hash !== here) return;
  shelve(library);
  drawnState = watchedState(library);
  const list = Object.entries(library.shows).map(([id, show]) => {
    const eps = Object.values(show.eps);
    const watched = eps.filter((e) => e.done).length;
    // Of one marked by hand only the usual length is known.
    const seconds = eps.reduce((sum, e) => sum + (e.done ? e.duration || (show.meta?.minutes ?? MINUTES) * 60 : e.time), 0);
    const { state, score } = noteOf({ id, malId: show.malId }, show);
    return { id, show, watched, seconds, score, group: state ?? (isFinished(show) ? "finished" : "watching") };
  }).sort((a, b) => b.show.updatedAt - a.show.updatedAt);
  const sum = (key) => list.reduce((n, s) => n + s[key], 0);
  const inGroup = (group) => list.filter((s) => !group || s.group === group);
  const scored = (some, score) => some.filter((s) => !score || (score === "none" ? !s.score : score === "best" ? s.score : s.score === Number(score)));
  const number = (label, value) => el("div", {}, el("strong", { textContent: value }), el("small", { textContent: label }));
  const row = ({ id, show, watched, seconds, score: given, group }) => {
    const { meta, malId } = show;
    const href = `#/anime/${id}`;
    const total = meta?.total;
    return tinted(el("article", { show: { id }, className: isFavorite({ id, malId }) ? "fav" : "" },
      ...(meta?.banner ? [el("img", { className: "art", src: meta.banner, alt: "", loading: "lazy" })] : []),
      el("a", { className: "pic", href, ariaLabel: nameOf(show) }, cover(show)),
      el("div", {}, el("h3", {}, el("a", { href, textContent: nameOf(show) })),
        el("small", {}, group !== "watching" ? el("b", { className: group, textContent: GROUPS[group] }) : `${watched}${total ? ` of ${total}` : ""} episode${(total ?? watched) === 1 ? "" : "s"}`, ` · ${hours(seconds)}`, ...(given ? [` · Your score: ${given}`] : [])),
        ...(malId ? [siteLinks(malId, show.title)] : []))), meta);
  };
  const panel = el("section", { className: "panel" });
  const draw = () => {
    const some = scored(inGroup(only.group), only.score);
    if (only.score === "best") some.sort((a, b) => b.score - a.score);
    const chip = (text, count, key, value) => {
      const on = only[key] === value;
      const b = button(`chip${on ? " on" : ""}`, text, () => { only[key] = on ? "" : value; draw(); }, text, el("small", { textContent: count }));
      b.ariaPressed = on;
      return b;
    };
    const ofGroup = inGroup(only.group);
    const chips = el("div", { className: "chips all" }, chip("All", scored(list, only.score).length, "group", ""),
      ...Object.entries(GROUPS).map(([group, text]) => chip(text, scored(inGroup(group), only.score).length, "group", group)),
      chip("No score", scored(ofGroup, "none").length, "score", "none"));
    const score = select("Score", [["", "Any score"], ["best", "Best first"], ...Array.from({ length: 10 }, (_, i) => String(10 - i)).map((n) => [n, `★ ${n} (${scored(ofGroup, n).length})`])],
        only.score === "none" ? "" : only.score, (n) => { only.score = n; draw(); });
    panel.replaceChildren(el("div", { className: "head" }, heading("list", "What you watched", some.length), ...(list.length ? [score] : [])), ...(list.length ? [chips] : []),
      some.length ? el("div", { className: "cards" }, ...some.map(row)) : el("p", { className: "status", textContent: list.length ? "No shows with these filters." : "Nothing yet. What you watch here is counted." }));
  };
  draw();
  view.className = "full";
  view.replaceChildren(
    el("section", {}, el("div", { className: "head" }, el("h1", { textContent: "Watch history" })),
      el("div", { className: "numbers" }, number("Watching", inGroup("watching").length), number("Finished", inGroup("finished").length), number("Anime", list.length), number("Episodes watched", sum("watched").toLocaleString("en-US")), number("Time watching", hours(sum("seconds"))))),
    panel);
}

// The sites anichip depends on, in the order of the health page: name, and what stops without it.
const SERVICES = {
  internet: ["Your internet", "Nothing opens without it."],
  site: ["Search and episodes", "Search finds less, and episodes come from the backup."],
  video: ["Video", "Episodes play from the backup."],
  backup: ["Backup video", "Nothing takes the place of the video site while it fails."],
  anilist: ["Covers and seasons", "Season, Popular and the details of shows stop updating. What was already loaded still shows."],
  anizip: ["Episode pictures and dates", "Episodes show without their picture, title and date."],
  aniskip: ["Skip opening and ending", "The skip buttons are missing in some episodes."],
  github: ["App updates", "New versions are not announced."],
};
const LABELS = { ok: "Working", slow: "Slow", down: "Not working", unknown: "Not checked" };
let health = []; // as the server last sent it, see status.mjs
const isBad = ({ state }) => state === "down" || state === "slow";
function setHealth(now) {
  const back = now.filter((s) => s.state === "ok" && health.some((h) => h.key === s.key && h.state === "down"));
  health = now;
  const worst = ["down", "slow"].find((state) => now.some((s) => s.state === state)) ?? "ok";
  gear.dataset.health = worst;
  const line = document.querySelector('#settings a[href="#/status"]');
  line.dataset.health = worst;
  line.querySelector("small").textContent = { ok: "No problems seen", slow: "Something is slow", down: "Something is not working" }[worst];
  if (back.length) notify(`${back.map((s) => SERVICES[s.key][0]).join(", ")}: working again.`);
  drawHealth();
}
const readHealth = () => api("/api/status").then(setHealth, () => {});
const testService = (key) => api(`/api/status?key=${key}`, { method: "POST" }).catch(() => null);
// Every minute: what the server noticed, and the ones with a problem are tested.
async function checkAgain() {
  if (document.hidden) return;
  await readHealth();
  const waiting = health.some(isBad) ? health.filter((s) => isBad(s) || s.reason) : [];
  await Promise.all(waiting.map((s) => testService(s.key)));
  if (waiting.length) await readHealth();
}
let testing = new Set();
function drawHealth() {
  const box = document.getElementById("services");
  if (!box) return;
  const at = (time) => {
    const date = new Date(time);
    const hour = date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
    return date.toDateString() === new Date().toDateString() ? hour : `${dayMonth(date)}, ${hour}`;
  };
  const down = health.filter(isBad).length;
  document.getElementById("summary").textContent = testing.size ? "Checking..." : down ? `${down} of ${health.length} with a problem.` : health.every((s) => s.state === "ok") ? "Everything is working." : "Not everything could be checked.";
  box.replaceChildren(...health.map((s) => {
    const [name, effect] = SERVICES[s.key];
    const checking = testing.has(s.key);
    return el("li", { className: checking ? "checking" : s.state },
      el("div", {}, el("b", { textContent: name }), ...(!checking && s.reason ? [el("small", { textContent: isBad(s) ? `${s.reason} ${s.state === "down" ? effect : ""}` : s.reason })] : [])),
      el("span", {}, checking ? "Checking" : LABELS[s.state], ...(!checking && s.since ? [el("small", { textContent: `since ${at(s.since)}` })] : [])));
  }));
}
async function renderStatus() {
  const again = button("", "Check again", () => check(), "Check again");
  const check = async () => {
    again.disabled = true;
    testing = new Set(Object.keys(SERVICES));
    drawHealth();
    await Promise.all(Object.keys(SERVICES).map((key) => testService(key).then(async () => { testing.delete(key); await readHealth(); })));
    again.disabled = false;
  };
  view.className = "";
  view.replaceChildren(el("div", { className: "head" }, el("h1", { textContent: "Service health" }), again), el("p", { id: "summary", className: "status" }),
    el("section", { className: "panel" }, el("ul", { id: "services" })),
    el("p", { className: "status", textContent: "anichip uses these sites but does not run them, so it cannot tell when one will be back. While one is not working it checks again every minute. Times count from when anichip noticed." }));
  await readHealth();
  await check();
}

// The same history on every device, through a private repository on GitHub: see sync.mjs.
const SYNC_NAME = "anichip-history";
const showSync = ({ on, error }) => {
  document.querySelector('#settings a[href="#/sync"] small').textContent = !on ? "Off" : error ? "Needs attention" : "On";
};
async function renderSync() {
  const here = location.hash;
  const now = await api("/api/sync");
  if (location.hash !== here) return;
  draw(now);
  function draw(state) {
    showSync(state);
    const status = el("p", { className: "status" });
    const run = (b, options, done) => async (e) => {
      e?.preventDefault();
      b.disabled = true;
      status.className = "status";
      status.textContent = "Talking to GitHub...";
      try {
        draw(await api("/api/sync", options()));
        notify(done);
      } catch (err) {
        status.className = "status error";
        status.textContent = err.message;
        b.disabled = false;
      }
    };
    const link = (href, text) => el("a", { href, target: "_blank", rel: "noopener", textContent: text });
    const title = el("div", { className: "head" }, el("h1", { textContent: "Sync devices" }));
    view.className = "";
    if (state.on) {
      const again = button("primary", "Sync now", (e) => run(again, () => ({ method: "POST" }), "Synced.")(e), "Sync now");
      const off = button("", "Turn off", (e) => run(off, () => ({ method: "DELETE" }), "Sync is off on this device.")(e), "Turn off on this device");
      if (state.error) Object.assign(status, { className: "status error", textContent: state.error });
      else status.textContent = state.at ? `Last synced ${new Date(state.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}.` : "";
      return view.replaceChildren(title, el("section", { className: "panel sync" },
        el("p", {}, "Your history and favorites are shared through ", link(`https://github.com/${state.repo}`, state.repo), "."), status, el("div", { className: "row" }, again, off)));
    }
    const key = el("input", { type: "password", placeholder: "Paste the key here", ariaLabel: "Key of GitHub", autocomplete: "off", spellcheck: false });
    const go = el("button", { className: "primary", textContent: "Turn on" });
    const form = el("form", {}, key, go);
    form.addEventListener("submit", run(go, () => ({ method: "POST", body: key.value.trim() || " " }), "Sync is on."));
    view.replaceChildren(title, el("section", { className: "panel sync" },
      el("p", { textContent: "Watch on one device and go on from the same place on another. Your history and favorites are kept in a private repository of yours on GitHub, and nowhere else." }),
      el("ol", {},
        el("li", {}, "On GitHub, have a ", el("b", { textContent: "private" }), ` repository named `, el("b", { textContent: SYNC_NAME }), ". ", link(`https://github.com/new?name=${SYNC_NAME}&visibility=private`, "Create it")),
        el("li", {}, link("https://github.com/settings/personal-access-tokens/new?name=anichip&expires_in=366&contents=write", "Make a key"), ". Under ", el("b", { textContent: "Repository access" }),
          ", choose ", el("b", { textContent: "Only select repositories" }), " and that one. The rest is filled in: press ", el("b", { textContent: "Generate token" }), " and copy it."),
        el("li", {}, "Paste it here, and do steps 2 and 3 on the other device.")),
      form, status));
  }
}

// Each episode watched goes to the person's list on MyAnimeList: see mal.mjs.
const showMal = ({ on, error, url }) => {
  const line = document.querySelector('#settings a[href="#/mal"]');
  line.hidden = !on && !url; // only who has a Client ID sees it
  line.lastChild.textContent = !on ? "Off" : error ? "Needs attention" : "On";
};
async function renderMal() {
  const here = location.hash;
  let shown = null;
  // Again and again, because the sign-in ends outside this page.
  for (let first = true; first || location.hash === here; first = false) {
    const state = await api("/api/mal").catch((err) => { if (first) throw err; });
    if (location.hash !== here) return;
    if (state && JSON.stringify(state) !== shown) {
      shown = JSON.stringify(state);
      draw(state);
    }
    await wait(2000);
  }
  function draw(state) {
    const { on, user, last, error, url } = state;
    showMal(state);
    const link = (props, text) => el("a", { target: "_blank", rel: "noopener", ...props }, text);
    const when = (at) => new Date(at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
    const off = button("", "Sign out", async () => {
      off.disabled = true;
      await api("/api/mal", { method: "DELETE" }).then(draw, notifyError);
    }, "Sign out on this device");
    view.className = "";
    view.replaceChildren(el("div", { className: "head" }, el("h1", { textContent: "MyAnimeList" })), el("section", { className: "panel sync" }, ...(on ? [
      el("p", {}, "The episodes you finish, your scores, and the shows you pause or drop go to the list of ", link({ href: `https://myanimelist.net/animelist/${user}` }, user), "."),
      el("p", { className: `status${error ? " error" : ""}`, textContent: error ?? (last ? `Last added: ${last.title}, episode ${last.ep}, ${when(last.at)}.` : "Nothing added yet.") }),
      el("div", { className: "row" }, off),
    ] : [
      el("p", { textContent: "Sign in once, and each episode you finish here is added to your list within a minute. So are your scores, and the shows you pause or drop. A show is marked as completed when you finish its last episode." }),
      el("p", { className: "status", textContent: "It starts with the next episode you watch. The scores you already gave there show up here. Nothing is ever removed from your list." }),
      el("div", { className: "row" }, link({ href: url, className: "button primary" }, "Sign in with MyAnimeList")),
    ])));
  }
}

async function renderImport() {
  view.replaceChildren(el("h1", { textContent: "Import" }), el("p", { className: "status", textContent: "Reading MyAnimeList and ani-cli..." }));
  const here = location.hash;
  const { user, shows, opened, missing } = await api("/api/import");
  if (location.hash !== here) return;
  const rows = [];
  const row = (show, checked, note) => {
    const check = el("input", { type: "checkbox", checked });
    const count = el("input", { type: "number", min: 0, max: show.meta?.out ?? 9999, value: show.watched, ariaLabel: `Episodes watched of ${show.title}` });
    rows.push({ show, check, count });
    return el("li", {}, el("label", {}, check, cover(show), el("span", {}, show.title, el("small", { textContent: note }))), el("span", { className: "count" }, "Watched ", count));
  };
  const source = (s) => [s.mal !== null && `MyAnimeList: ${s.mal}`, s.aniCli !== null && `ani-cli: opened ${s.aniCli}`].filter(Boolean).join(", ");
  shows.sort((a, b) => (b.aniCli !== null) - (a.aniCli !== null));
  const main = shows.map((s) => row(s, true, source(s)));
  const extra = opened.map((s) => row({ ...s, watched: 0 }, false, "ani-cli: opened 1"));
  const button = el("button", { className: "primary", textContent: "Import selected" });
  button.addEventListener("click", async () => {
    button.disabled = true;
    const items = rows.filter((r) => r.check.checked).map((r) => ({ id: r.show.id, title: r.show.title, watched: Number(r.count.value) }));
    try {
      const { gone } = await api("/api/import", { method: "POST", body: JSON.stringify(items) });
      if (gone.length) notify(`No longer on the provider: ${gone.join(", ")}.`);
      location.hash = "#/";
    } catch (err) {
      button.disabled = false;
      notifyError(err);
    }
  });
  view.replaceChildren(
    el("h1", { textContent: "Import" }),
    el("p", { className: "status", textContent: "Check the shows to add and how many episodes you watched. ani-cli only knows which episode you opened, so that one is not counted. Where the lists disagree, the higher number is filled in." }),
    ...(user ? [] : [el("p", { className: "status error", textContent: "No MyAnimeList user set in .data/config.json, so only ani-cli was read." })]),
    main.length ? el("ul", { className: "import" }, ...main) : el("p", { className: "status", textContent: "Nothing new to import." }),
    ...(missing.length ? [el("p", { className: "status", textContent: `Not found on the provider: ${missing.join(", ")}.` })] : []),
    ...(extra.length ? [el("details", {}, el("summary", { textContent: `Only episode 1 opened in ani-cli (${extra.length})` }), el("ul", { className: "import" }, ...extra))] : []),
    button);
}

// One show, opened by its provider id (#/anime/) or its MyAnimeList id (#/show/).
let opened = null; // { hash, show, extras }: drawing again after a click needs only the progress
async function renderShow(query, dubFirst) {
  const here = location.hash;
  if (opened?.hash === here && opened.drawn) return drawShow(dubFirst);
  view.className = "";
  view.replaceChildren(el("p", { className: "status", textContent: "Loading..." }));
  const asked = new URLSearchParams(query);
  const newest = api(`/api/show?${asked}`);
  newest.catch(() => {}); // it may fail before it is waited for
  // First what is saved, then the episodes, and the newest of everything if it differs.
  const saved = await api(`/api/show?${asked}&saved`);
  if (location.hash !== here) return;
  const mine = opened = { hash: here, show: saved };
  const show = (now) => {
    if (now !== saved && now.id && now.episodes?.length) episodeCache[now.id] = now.episodes;
    if (opened !== mine || (mine.drawn && JSON.stringify(now) === JSON.stringify(mine.show))) return;
    mine.show = now;
    mine.drawn = true;
    return drawShow(dubFirst);
  };
  try {
    // Coming from a list of dubbed shows, an episode opens dubbed, so that has to be known first.
    if (dubFirst && saved.dub === null) saved.episodes = null;
    if (saved.meta || saved.episodes) show(saved);
    if (saved.id && !saved.episodes && !dubFirst) {
      const episodes = await api(`/api/episodes?id=${encodeURIComponent(saved.id)}`);
      if (episodes.length) show({ ...saved, episodes });
    }
    await show(await newest);
  } catch (err) {
    if (opened !== mine || mine.show.episodes) return; // the saved ones stay
    opened = null;
    const place = view.querySelector(".episodes"); // where they were being waited for
    if (!place) throw err;
    place.replaceChildren(el("p", { className: "status error" }, ...explained(err)));
  }
}
async function drawShow(dubFirst) {
  const mine = opened;
  const progress = await api("/api/progress");
  if (opened !== mine) return;
  const { mpv, shows } = progress;
  shelve(progress);
  drawnState = watchedState(progress);
  const { id, malId, meta, dub } = mine.show;
  const loading = !mine.show.episodes;
  const list = mine.show.episodes ?? [];
  const title = mine.show.title ?? titles[id] ?? meta?.title ?? id;
  if (id) {
    rememberTitle(id, title, meta?.romaji);
    remember("titles", titles);
    remember("originals", originals);
    // Coming from a list of dubbed shows, that is what the person wants to hear.
    if (dubFirst && dub && !audio[id]) setAudio(id, true);
  }
  const said = noteOf({ id, malId }, shows[id]);
  const show = { last: null, eps: {}, ...shows[id], title, meta };
  if (mpv && (shows[id] || said.score)) show.rate = { score: said.score, open: () => rate(showOf(view.querySelector(".hero"))) };
  const next = mpv && (list.length || (loading && shows[id])) ? upNext(show) : null;
  const facts = [meta?.studio, meta?.total && countEpisodes(meta.total)].filter(Boolean).join(" · ");
  const state = said.state ? STATES[said.state] : meta?.out === 0 ? premiere(meta.start) : loading ? null : !list.length ? "Not matched automatically." : mpv && !next ? "You are up to date." : null;

  const dubOn = Boolean(dub) && wantsDub(id);
  const voice = (on, text) => {
    const b = button(on === dubOn ? "on" : "", text, () => { setAudio(id, on); route(); }, text);
    b.ariaPressed = on === dubOn;
    return b;
  };
  const voices = dub === null || !list.length ? []
    : !dub ? [el("span", { className: "audio", textContent: "No English dub" })]
    : [el("div", { className: "audio" }, ...(dub < list.length ? [`Dubbed up to episode ${list[dub - 1].ep}`] : []),
      el("div", { className: "tabs" }, voice(false, "Original"), voice(true, "English dub")))];
  const undubbed = new Set(dubOn ? list.slice(dub).map((e) => e.ep) : []);

  const grid = el("div", { className: "episodes wide" });
  if (loading) {
    grid.append(el("p", { className: "status", textContent: "Loading episodes..." }));
  } else if (mpv) {
    grid.append(...list.map((e) => episodeTile(id, title, e, show, next, undubbed.has(e.ep))));
    const from = Math.floor(Number(list.at(-1)?.ep ?? 0)) + 1;
    for (let n = from; n <= (meta?.total ?? 0); n++) {
      const note = meta.next?.episode === n ? `Airs ${airDate(meta.next)}` : "Not out yet";
      grid.append(el("div", { className: "tile" }, el("button", { className: "play", disabled: true }, ...tileParts(n, note))));
    }
  } else {
    grid.append(...list.map(({ ep }) => el("div", { className: `tile${ep === lastEp[id] ? " next" : ""}` },
      el("a", { className: "play", href: `#/watch/${id}/${ep}` }, ...tileParts(ep, ep === lastEp[id] ? "Last watched" : undubbed.has(ep) ? "Not dubbed yet" : "")))));
  }
  const synopsis = new DOMParser().parseFromString(meta?.synopsis ?? "", "text/html").body.textContent.trim();
  const similar = el("section", { className: "panel", hidden: true });
  view.className = "full";
  view.replaceChildren(
    about(hero(show, facts, next, ...(next ? [playButton(id, show, next)] : []), ...(state ? [el("strong", { textContent: state })] : []), ...(malId ? [siteLinks(malId, title)] : []),
      // The provider sometimes files a show under another id; its own search still finds it.
      ...(!loading && !list.length && meta?.out !== 0 ? [el("a", { href: `#/search/${encodeURIComponent(title)}`, className: "button", textContent: "Search for it by name" })] : [])), { id, malId, title }),
    el("div", { className: "split" },
      ...(synopsis ? [el("section", { className: "panel about" }, el("div", { className: "head" }, heading("info", "About")), el("p", { className: "synopsis", textContent: synopsis }))] : []),
      ...(grid.children.length ? [el("section", { className: "panel" }, el("div", { className: "head" }, heading("list", "Episodes", list.length), ...voices), grid)] : [])),
    similar);

  // The episode the button opens is the one most likely next, so the server gets it ready.
  const target = next && toContinue(list, show);
  if (target) api(`/api/play?${new URLSearchParams({ id, epId: target.epId, lang: subsBox.value, ...(wantsDub(id) && { dub: 1 }), ready: 1 })}`, { method: "POST" }).catch(() => {});

  // The pictures and the recommendations come from other sites, so the page does not wait for them.
  if (!malId) return;
  const extras = await (mine.extras ??= api(`/api/extras?malId=${malId}`).catch(() => { mine.extras = null; }));
  if (!extras || !similar.isConnected) return; // or it was drawn again meanwhile
  const { episodes, similar: like } = extras;
  const today = new Date().toLocaleDateString("sv"); // as 2026-10-06
  for (const tile of document.querySelectorAll(".tile")) {
    const info = episodes[tile.querySelector("b").textContent];
    const image = info?.image ?? meta?.banner ?? meta?.cover;
    if (image) tile.querySelector(".thumb").replaceChildren(el("img", { src: image, alt: "", loading: "lazy" }));
    if (info?.title) tile.querySelector("em").textContent = info.title;
    if (!info?.date) continue;
    const coming = tile.querySelector(".play").disabled;
    if (!coming) tile.querySelector("time").textContent = shortDate(info.date);
    else if (info.date >= today) tile.querySelector("small").textContent = `Airs ${shortDate(info.date)}`;
  }
  if (like.length) {
    similar.hidden = false;
    similar.replaceChildren(el("div", { className: "head" }, heading("spark", "More like this")), posterRow(like));
  }
}

// The picture, the title and the date are filled in later, by the number.
const tileParts = (ep, note) => [el("div", { className: "thumb" }),
  el("div", { className: "text" }, el("b", { textContent: ep }), el("em"), el("div", { className: "when" }, el("time"), el("small", { textContent: note })))];

function episodeTile(id, title, { ep, epId }, { eps }, next, undubbed) {
  const rec = eps[ep];
  const isNext = next?.ep === Number(ep);
  const note = rec?.done ? "Watched" : rec ? `Stopped at ${clock(rec.time)}` : undubbed ? "Not dubbed yet" : isNext ? "Up next" : "";
  const mark = () => markEpisode(id, title, ep, !rec?.done);
  const play = (restart) => playInMpv(id, title, { ep, epId }, restart);
  const check = button("check", `${rec?.done ? "Unmark" : "Mark as watched up to"} episode ${ep}`, mark, el("i", {}, icon("check")));
  const stopped = !rec?.done && rec?.time;
  const menu = [
    ["play", stopped ? `Continue from ${clock(rec.time)}` : "Play", () => play(false)],
    ...(stopped ? [["restart", "Play from the start", () => play(true)]] : []),
    ["check", rec?.done ? "Mark as not watched" : "Mark as watched", mark],
    ...noteItems(showOf({ show: { id } })),
  ];
  return el("div", { className: `tile${rec?.done ? " seen" : ""}${isNext ? " next" : ""}`, menu },
    button("play", `Play episode ${ep}`, () => play(false), ...tileParts(ep, note)), check);
}

// The server writes "line:X%,end" on every cue so its bottom edge sits at X% of the video.
// Safari and Firefox honor the ",end" alignment. Chromium ignores it and would put the cue's
// top at X%, so there the cues are drawn in an overlay this page positions itself.
const NATIVE_CUE_ALIGN = "lineAlign" in (window.VTTCue?.prototype ?? {});
const DEFAULT_BOTTOM = 95; // percent of the video height, for shows without an offset

function attachSubtitles(player, video, url) {
  const trackEl = el("track", { kind: "subtitles", srclang: "en", label: "English", src: url, default: NATIVE_CUE_ALIGN });
  video.append(trackEl);
  if (NATIVE_CUE_ALIGN) return null;

  const track = trackEl.track;
  const lines = el("div", { className: "lines" });
  const overlay = el("div", { className: "subs" }, lines);
  player.append(overlay);
  // Native fullscreen would show the video element alone, without the overlay.
  video.controlsList?.add("nofullscreen");

  // Match the overlay to the picture inside the element (object-fit: contain letterboxes it).
  const place = () => {
    const vw = video.videoWidth || 16;
    const vh = video.videoHeight || 9;
    const r = video.getBoundingClientRect();
    const p = player.getBoundingClientRect();
    const scale = Math.min(r.width / vw, r.height / vh);
    const w = vw * scale;
    const h = vh * scale;
    Object.assign(overlay.style, {
      left: `${r.left - p.left + (r.width - w) / 2}px`,
      top: `${r.top - p.top + (r.height - h) / 2}px`,
      width: `${w}px`,
      height: `${h}px`,
      fontSize: `${h * 0.055}px`,
    });
  };
  new ResizeObserver(place).observe(video);
  video.addEventListener("loadedmetadata", place);

  const draw = () => {
    const cues = [...(track.activeCues ?? [])];
    lines.replaceChildren(...cues.map((c) => el("div", {}, c.getCueAsHTML())));
    const line = cues.find((c) => !c.snapToLines && typeof c.line === "number")?.line ?? DEFAULT_BOTTOM;
    lines.style.bottom = `${100 - line}%`;
  };
  track.mode = "hidden"; // still loads cues and fires cuechange, but the browser draws nothing
  track.addEventListener("cuechange", draw);
  // If the video element still goes fullscreen on its own, fall back to native cues there.
  document.addEventListener("fullscreenchange", () => {
    if (video.isConnected) track.mode = document.fullscreenElement === video ? "showing" : "hidden";
  });
  return overlay;
}

async function enterFullscreen(player) {
  await player.requestFullscreen();
  await screen.orientation?.lock?.("landscape").catch(() => {});
}

async function renderWatch(id, ep, from) {
  const title = titles[id] ?? id;
  const wantDub = wantsDub(id);
  const video = el("video", { controls: true, playsInline: true, autoplay: true });
  const player = el("div", { className: "player" }, video);
  const status = el("p", { className: "status", textContent: "Loading video..." });
  view.replaceChildren(player, el("h1", { textContent: `${pickName(title, originals[id])} · Episode ${ep}` }), status);
  try {
    const eps = await getEpisodes(id);
    const index = eps.findIndex((e) => e.ep === ep);
    if (index < 0) throw new Error(`Episode ${ep} not found.`);
    const src = await api(`/api/source?epId=${eps[index].epId}&title=${encodeURIComponent(title)}&lang=${encodeURIComponent(subsBox.value)}${wantDub ? "&dub" : ""}`);
    const missing = wantDub && !src.dub ? noDub(ep) : missingSubtitles(src.lang);
    if (missing) notify(missing);

    // English subtitles are left out over English voices.
    const overlay = src.subtitle && !(src.dub && subsBox.value === "English") ? attachSubtitles(player, video, src.subtitle) : null;
    // hls.js everywhere it runs, the iPhone included (iOS 17.1+ through ManagedMediaSource).
    // Safari's native HLS player is only the fallback: it loads this provider's playlists and
    // then fails with error 4 without fetching a single segment.
    if (window.Hls?.isSupported()) {
      hls = new Hls({ startPosition: from ?? -1 });
      hls.on(Hls.Events.ERROR, (_, data) => {
        if (data.fatal) showError(new Error(`Playback error: ${data.details}`));
      });
      hls.loadSource(src.master);
      hls.attachMedia(video);
    } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.addEventListener("error", () => {
        const e = video.error;
        showError(new Error(`Playback error ${e?.code ?? "?"}: ${e?.message || "the player gave no details"}`));
      });
      video.src = src.master;
      if (from) video.currentTime = from;
    } else {
      throw new Error("This browser cannot play HLS.");
    }

    lastEp[id] = ep;
    remember("lastEp", lastEp);
    const prev = eps[index - 1];
    const next = eps[index + 1];
    const navButton = (target, label) => {
      const b = el("button", { textContent: label, disabled: !target });
      b.addEventListener("click", () => { location.hash = `#/watch/${id}/${target.ep}`; });
      return b;
    };
    const all = el("a", { className: "button", href: `#/anime/${id}`, textContent: "Episodes" });
    const nav = el("div", { className: "nav" }, navButton(prev, "Previous"), all, navButton(next, "Next"));
    status.replaceWith(nav);
    if (overlay && player.requestFullscreen) {
      const full = el("button", { className: "primary wide", textContent: "Fullscreen" });
      full.addEventListener("click", () => enterFullscreen(player).catch((err) => showError(err)));
      nav.before(full);
    }
    video.addEventListener("ended", () => { if (next) location.hash = `#/watch/${id}/${next.ep}`; });
  } catch (err) {
    status.remove();
    showError(err);
  }
}

function route(from) {
  const here = location.hash;
  const fail = (err) => { if (location.hash === here) showError(err); };
  hls?.destroy();
  hls = null;
  const parts = location.hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
  const page = { "": 0, latest: 1, popular: 2, season: 3, dubbed: 4, search: null, import: 0 }[parts[0]];
  document.querySelectorAll("nav a").forEach((a, i) => a.classList.toggle("on", i === page));
  // The home draws itself again now and then, which must not wipe what is being typed.
  if (parts[0] !== "search" && document.activeElement !== searchForm.q) searchForm.q.value = "";
  if (parts[0] === "anime" && parts[1]) return renderShow({ id: parts[1] }, parts[2] === "dub").catch(fail);
  if (parts[0] === "show" && parts[1]) return renderShow({ malId: parts[1] }).catch(fail);
  if (parts[0] === "latest") return renderLatest(parts[1] ?? "1").catch(fail);
  if (parts[0] === "popular") return renderPopular();
  if (parts[0] === "dubbed") return renderDubbed();
  if (parts[0] === "season") {
    if (!parts[2]) return location.replace(browseHash(seasonAt(0)));
    const tags = (location.hash.split("/")[4] ?? "").split(",").filter(Boolean).map(decodeURIComponent);
    return renderBrowse({ year: parts[1], season: parts[2], tags }).catch(fail);
  }
  if (parts[0] === "search" && parts[1]) {
    // "dubbed" is not the name of a show: it asks for all of them.
    if (/^(english dub|(english |anime )?(dubbed|dublados?))$/i.test(parts[1].trim())) return renderDubbed();
    return renderSearch(parts[1], parts[2] === "dub").catch(fail);
  }
  // The home keeps its class while it loads again, or the page would shrink for a moment.
  if (parts[0]) view.className = "";
  if (parts[0] === "watch" && parts[1] && parts[2]) return renderWatch(parts[1], parts[2], from);
  if (parts[0] === "import") return renderImport().catch(fail);
  if (parts[0] === "stats") return renderStats().catch(fail);
  if (parts[0] === "sync") return renderSync().catch(fail);
  if (parts[0] === "mal") return renderMal().catch(fail);
  if (parts[0] === "status") return renderStatus().catch(fail);
  return renderHome().catch(fail);
}

// Installed copies: offers the new version, and loads the page again once it is running.
const updateBox = document.getElementById("update");
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// On: the new version goes in by itself, on the PC the next time the app opens (open.mjs).
const autoBox = document.getElementById("auto");
autoBox.value = localStorage.getItem("auto") === "off" ? "off" : "on";
autoBox.addEventListener("change", () => {
  localStorage.setItem("auto", autoBox.value);
  updateBox.hidden = true;
  const before = autoBox.value === "off" ? api("/api/update?forget", { method: "POST" }) : Promise.resolve();
  before.then(offerUpdate).catch(() => {});
});
let updateAlone = () => api("/api/update?get", { method: "POST" }); // phone.js has its own
async function offerUpdate() {
  const { current, version, tried } = await api("/api/update");
  const last = localStorage.getItem("version");
  if (current !== last) localStorage.setItem("version", current);
  if (last && current.localeCompare(last, "en", { numeric: true }) > 0) notify(`Updated to ${current}`);
  if (!version || !updateBox.hidden) return;
  // One that failed is offered with the button.
  if (autoBox.value === "on" && !tried && await updateAlone().then(() => true, () => false)) return;
  const [text, start] = updateBox.children;
  updateBox.title = `Version ${version}`;
  updateBox.hidden = false;
  start.onclick = async () => {
    start.hidden = true;
    text.textContent = "Downloading update";
    const timer = setInterval(async () => {
      const { percent } = await api("/api/update").catch(() => ({}));
      if (percent) text.textContent = `Downloading update ${percent}%`;
    }, 700);
    try {
      const res = await fetch("/api/update", { method: "POST" }).catch(() => null); // null: the installer already ended the server
      if (res && !res.ok) throw new Error(await res.text());
      clearInterval(timer);
      await wait(700); // for an answer still on its way
      text.textContent = "Installing update";
      for (let i = 0; i < 90; i++) {
        await wait(1000);
        const now = await api("/api/update").catch(() => null);
        if (now && now.current !== current) return location.reload();
      }
      throw new Error("The update did not finish. Close anichip and open it again.");
    } catch (err) {
      clearInterval(timer);
      notify(err.message, true);
      text.textContent = "New update available";
      start.hidden = false;
    }
  };
}
// Once phone.js is here. Offline, or no answer: asks again the next time it opens.
document.addEventListener("DOMContentLoaded", () => offerUpdate().catch(() => {}));
if (window.chrome?.webview) setInterval(() => offerUpdate().catch(() => {}), 3 * 60 * 60 * 1000); // a window may stay open for days

// Over the art of a show the menu has no background until the page moves.
const atTop = () => document.body.classList.toggle("top", scrollY < 30);
window.addEventListener("scroll", atTop, { passive: true });
atTop();

window.addEventListener("hashchange", () => {
  clearTimeout(typing);
  opened = null;
  scrollTo(0, 0);
  route();
});
// Coming back from mpv: show the new position. Only when something changed, because the click that
// brings the window to the front would hit a page being replaced and do nothing.
window.addEventListener("focus", () => { if (ABOUT_HISTORY.test(location.hash)) catchUp(); });
api("/api/sync").then(showSync, () => {});
// The Client ID may arrive later, from another device.
document.getElementById("settings").addEventListener("beforetoggle", () => api("/api/mal").then(showMal, () => {}));
api("/api/mal").then(showMal, () => {});
readHealth();
setInterval(checkAgain, 60000);
api("/api/progress").then(shelve, () => {}); // for the stars and menus of the pages that do not ask for it
route();
