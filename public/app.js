// Hash routes: #/ (search), #/anime/<id> (episodes), #/watch/<id>/<ep> (player).
const view = document.getElementById("view");
const titles = JSON.parse(localStorage.getItem("titles") ?? "{}"); // id -> title
const lastEp = JSON.parse(localStorage.getItem("lastEp") ?? "{}"); // id -> episode number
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

async function api(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

function showError(err) {
  view.append(el("p", { className: "status error", textContent: err.message }));
}

async function getEpisodes(id) {
  episodeCache[id] ??= await api(`/api/episodes?id=${encodeURIComponent(id)}`);
  return episodeCache[id];
}

function animeLink(id, title, note) {
  const a = el("a", { href: `#/anime/${id}`, textContent: title });
  if (note) a.append(el("small", { textContent: note }));
  a.addEventListener("click", () => {
    titles[id] = title;
    remember("titles", titles);
  });
  return el("li", {}, a);
}

function renderSearch() {
  const input = el("input", { type: "search", placeholder: "Search anime", value: sessionStorage.getItem("q") ?? "" });
  const results = el("ul", { className: "list" });
  const form = el("form", {}, input, el("button", { className: "primary", textContent: "Search" }));
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const q = input.value.trim();
    if (!q) return;
    sessionStorage.setItem("q", q);
    results.replaceChildren(el("li", { className: "status", textContent: "Searching..." }));
    try {
      const found = await api(`/api/search?q=${encodeURIComponent(q)}`);
      results.replaceChildren(...found.map((r) => animeLink(r.id, r.title)));
      if (!found.length) results.replaceChildren(el("li", { className: "status", textContent: "Nothing found." }));
    } catch (err) {
      results.replaceChildren();
      showError(err);
    }
  });

  const recent = Object.keys(lastEp).filter((id) => titles[id]);
  view.replaceChildren(form, results);
  if (recent.length) {
    view.append(
      el("h2", { textContent: "Continue watching" }),
      el("ul", { className: "list" }, ...recent.map((id) => animeLink(id, titles[id], `Last: episode ${lastEp[id]}`))),
    );
  }
  if (input.value) form.requestSubmit();
}

async function renderAnime(id) {
  view.replaceChildren(el("h1", { textContent: titles[id] ?? id }), el("p", { className: "status", textContent: "Loading episodes..." }));
  try {
    const eps = await getEpisodes(id);
    const grid = el("div", { className: "episodes" },
      ...eps.map((e) => el("a", { href: `#/watch/${id}/${e.ep}`, textContent: e.ep, className: e.ep === lastEp[id] ? "last" : "" })));
    view.replaceChildren(el("h1", { textContent: titles[id] ?? id }), grid);
  } catch (err) {
    showError(err);
  }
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

async function renderWatch(id, ep) {
  const title = titles[id] ?? id;
  const video = el("video", { controls: true, playsInline: true, autoplay: true });
  const player = el("div", { className: "player" }, video);
  const status = el("p", { className: "status", textContent: "Loading video..." });
  view.replaceChildren(player, el("h1", { textContent: `${title} · Episode ${ep}` }), status);
  try {
    const eps = await getEpisodes(id);
    const index = eps.findIndex((e) => e.ep === ep);
    if (index < 0) throw new Error(`Episode ${ep} not found.`);
    const src = await api(`/api/source?epId=${eps[index].epId}&title=${encodeURIComponent(title)}`);

    const overlay = src.subtitle ? attachSubtitles(player, video, src.subtitle) : null;
    // hls.js everywhere it runs, the iPhone included (iOS 17.1+ through ManagedMediaSource).
    // Safari's native HLS player is only the fallback: it loads this provider's playlists and
    // then fails with error 4 without fetching a single segment.
    if (window.Hls?.isSupported()) {
      hls = new Hls();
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

function route() {
  hls?.destroy();
  hls = null;
  const parts = location.hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
  if (parts[0] === "anime" && parts[1]) return renderAnime(parts[1]);
  if (parts[0] === "watch" && parts[1] && parts[2]) return renderWatch(parts[1], parts[2]);
  return renderSearch();
}

window.addEventListener("hashchange", route);
route();
