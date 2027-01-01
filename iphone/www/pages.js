// What the pages of app.js have of their own on a phone.

// The pictures of the banners are wide and the phone is narrow, so each one is moved to where its
// characters are: the part with the most skin with lines in it (faces), then the most detail.
const WINDOW = 0.6; // the part of a 16:9 picture that fits, see .art in phone.css
const places = new Map(); // address -> a promise of object-position
const known = JSON.parse(localStorage.getItem("places") ?? "{}"); // the ones found before, or the banner waits for them each time
async function placeOf(url) {
  const small = url.replace(/(artworks\.thetvdb\.com.*)(\.\w+)$/, "$1_t$2");
  let res = await fetch(small);
  if (!res.ok && small !== url) res = await fetch(url);
  const image = await createImageBitmap(await res.blob());
  const [w, h] = [Math.round((54 * image.width) / image.height), 54];
  const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h });
  const pen = canvas.getContext("2d");
  pen.drawImage(image, 0, 0, w, h);
  const { data } = pen.getImageData(0, 0, w, h);
  const light = Float32Array.from({ length: w * h }, (_, i) => (data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2]) / 765);
  const lines = light.map((l, i) => (i % w && (i + 1) % w && i > w && i < w * (h - 1) ? Math.abs(4 * l - light[i - 1] - light[i + 1] - light[i - w] - light[i + w]) : 0));
  const columns = new Float32Array(w);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const [r, g, b] = [data[i * 4] / 255, data[i * 4 + 1] / 255, data[i * 4 + 2] / 255];
      const most = Math.max(r, g, b);
      const colour = (most - Math.min(r, g, b)) / Math.max(most, 0.001);
      const skin = most > 0.6 && r >= g && g >= b * 0.95 && colour > 0.08 && colour < 0.5 && r - b > 0.05;
      let near = 0;
      if (skin) for (const d of [-w - 1, -w, -w + 1, -1, 0, 1, w - 1, w, w + 1]) near += lines[i + d];
      columns[x] += (Math.min(near, 1.5) * 3 + lines[i] * 0.5 + colour * 0.05) * (y < h * 0.75 ? 1 : 0.3);
    }
  }
  const n = Math.round(h * (16 / 9) * WINDOW);
  if (n >= w) return "50%";
  let [best, at] = [-1, 0];
  for (let x = 0; x <= w - n; x++) {
    let sum = 0;
    for (let k = 0; k < n; k++) sum += columns[x + k] * (1 - 0.35 * Math.abs((2 * k) / (n - 1) - 1)); // the middle counts more
    if (sum > best) [best, at] = [sum, x];
  }
  return `${((100 * at) / (w - n)).toFixed(1)}%`;
}
const placed = (url) => {
  if (known[url]) return known[url];
  if (!places.has(url)) places.set(url, placeOf(url).then((x) => {
    known[url] = x;
    for (const old of Object.keys(known).slice(0, -300)) delete known[old];
    remember("places", known);
    return x;
  }).catch((err) => { tell("log", `place: ${err}`); return "50%"; }));
  return places.get(url);
};
async function place(img) {
  if (img.classList.contains("blur")) return;
  img.classList.add("moving"); // not seen until it is in its place
  const x = await Promise.race([placed(img.src), wait(4000).then(() => "50%")]);
  img.style.objectPosition = `${x} 50%`;
  img.classList.remove("moving");
}
// The banner of AniList is a strip: a show's page gets one of the larger pictures, as the home does.
async function largerArt(hero, malId) {
  const [url] = await api(`/api/backdrops?malId=${malId}`).catch(() => []);
  const old = hero.querySelector(".art");
  if (!url || !hero.isConnected || old?.src === url) return;
  const img = el("img", { className: "art", src: url, alt: "" });
  try { await img.decode(); } catch { return; }
  old?.remove();
  hero.querySelector(".who").before(img);
}

// A star on the page of a show, which the menu has too.
const star = button("", "Favorite", () => {
  const show = onPage();
  if (show) setFavorite(show, !isFavorite(show)).then(drawStar);
}, icon("star"));
star.id = "star";
document.getElementById("gear").before(star);
const onPage = () => { const hero = view.querySelector(":scope > .hero"); return hero && showOf(hero); };
function drawStar() {
  const show = onPage();
  star.hidden = !show;
  if (show) star.classList.toggle("on", isFavorite(show));
  star.ariaPressed = Boolean(show && isFavorite(show));
}

// A long show in parts of a hundred. The part with the next episode is the one open.
const PART = 100;
const parts = new Map(); // address -> the part chosen there
function cut(grid) {
  const tiles = [...grid.children];
  if (tiles.length <= PART || grid.previousElementSibling?.matches(".parts")) return;
  const here = location.hash;
  const next = tiles.findIndex((t) => t.classList.contains("next"));
  const bar = el("div", { className: "chips parts" });
  const number = (t) => t.querySelector("b").textContent;
  const open = (n) => {
    tiles.forEach((t, i) => { t.hidden = Math.floor(i / PART) !== n; });
    [...bar.children].forEach((b, i) => b.classList.toggle("on", i === n));
    const on = bar.children[n];
    bar.scrollLeft = on.offsetLeft - (bar.clientWidth - on.offsetWidth) / 2;
  };
  for (let i = 0; i * PART < tiles.length; i++) {
    const text = `${number(tiles[i * PART])}–${number(tiles[Math.min((i + 1) * PART, tiles.length) - 1])}`;
    bar.append(button("", `Episodes ${text}`, () => { parts.set(here, i); open(i); }, text));
  }
  grid.before(bar);
  open(parts.get(here) ?? Math.floor(Math.max(0, next) / PART));
}

// Each page is fixed up as soon as app.js draws it, before it is on screen.
new MutationObserver((changes) => {
  for (const { addedNodes } of changes) {
    for (const node of addedNodes) {
      if (node.nodeType !== 1) continue;
      for (const img of node.matches(".hero .art") ? [node] : node.querySelectorAll(".hero .art")) place(img);
      for (const grid of node.querySelectorAll(".episodes")) cut(grid);
      // The episode of the first button to go on with a show is the one most likely next.
      const go = node.matches("#view > .hero, #view > .stage") && [...node.querySelectorAll(".primary")].find((b) => b.opens);
      if (go) setTimeout(() => { if (go.isConnected && !closePlayer) prepareNext(...go.opens); }, 500);
      if (node.matches("#view > .hero")) {
        const bar = node.querySelector(":scope > .bar");
        if (bar) node.querySelector(".sites")?.before(bar); // right under the button that goes on from there
        const { malId } = showOf(node);
        if (malId) largerArt(node, malId);
      }
    }
  }
  drawStar();
}).observe(view, { childList: true, subtree: true });
drawStar();

// A movie has no episodes. `opens` is for the observer above.
const playButtonOnly = playButton;
playButton = (id, show, next) => {
  const b = playButtonOnly(id, show, next);
  for (const text of b.childNodes) if (show.meta?.movie && text.nodeType === 3) text.data = text.data.replace(/episode \d+/, "movie");
  b.opens = [id, next.ep];
  return b;
};

// The way back goes to where the page was left.
history.scrollRestoration = "manual";
const left = new Map(); // entry of the history -> how far down it was
let entry = null;
const enter = () => {
  const known = history.state?.entry;
  entry = known ?? Date.now() + Math.random();
  if (!known) history.replaceState({ entry }, "");
  return known && left.get(entry);
};
enter();
addEventListener("scroll", () => { if (!document.documentElement.classList.contains("playing")) left.set(entry, scrollY); }, { passive: true });
addEventListener("hashchange", async () => {
  const y = enter();
  if (!y) return;
  const mine = entry;
  let touched = false;
  addEventListener("pointerdown", () => { touched = true; }, { once: true });
  for (let i = 0; i < 60 && mine === entry && !touched; i++) {
    if (document.documentElement.scrollHeight - innerHeight >= y) return scrollTo(0, y);
    await wait(100);
  }
});

// A page that did not open can be asked for again, and is when the connection is back.
const showErrorOnly = showError;
showError = (err) => {
  showErrorOnly(err);
  view.append(button("again", "Try again", () => route(), "Try again"));
};
addEventListener("online", () => { if (view.querySelector(".again")) route(); });

// Pulling the page down from its top loads it again: first what the other devices did, then the lists
// older than a minute. The iPhone taps the finger (App.swift) when it starts.
const PULL = 110; // how far the finger goes
const pullMark = el("div", { id: "pull", ariaHidden: "true", innerHTML: '<svg viewBox="0 0 24 24"><path d="M12 4a8 8 0 1 1-7.4 5"/></svg>' });
document.body.append(pullMark);
const pullTo = (far) => pullMark.style.setProperty("--far", far);
let refreshing = false;
async function refresh() {
  if (refreshing) return;
  refreshing = true;
  tell("tap", true);
  pullMark.classList.add("busy");
  pullTo(1);
  const here = location.hash;
  const load = async () => {
    const { renew } = await engine;
    await Promise.race([api("/api/sync", { method: "POST" }).then(showSync), wait(5000)]);
    if (location.hash !== here || closePlayer) return;
    for (const id of Object.keys(episodeCache)) delete episodeCache[id];
    renew();
    await route();
  };
  await Promise.all([Promise.race([load().catch((err) => tell("log", `refresh: ${err}`)), wait(12000)]), wait(800)]);
  pullMark.classList.remove("busy");
  pullTo(0);
  refreshing = false;
}
let pull = null; // { x, y } of the finger when the page was at its top
const pullMove = (x, y) => {
  if (!pull || refreshing) return;
  if (scrollY > 0) { pull = { x, y }; return pullTo(0); }
  const by = y - pull.y;
  if (by < 2 * Math.abs(x - pull.x)) return pullTo(0);
  pullTo(Math.min(1, Math.max(0, (by - 20) / (PULL - 20))));
  if (by < PULL) return;
  pull = null;
  refresh();
};
const pullEnd = () => {
  pull = null;
  pullMark.classList.remove("held");
  if (!refreshing) pullTo(0);
};
const pullStart = (x, y, target) => {
  const typing = view.querySelector("input")?.value || document.activeElement?.matches("input");
  if (refreshing || closePlayer || typing || target.closest("#menu, #settings, #suggest, #rate, nav")) return;
  pull = { x, y };
  pullMark.classList.add("held");
};
addEventListener("touchstart", ({ touches, target }) => (touches.length > 1 ? pullEnd() : pullStart(touches[0].clientX, touches[0].clientY, target)), { passive: true });
addEventListener("touchmove", ({ touches: [t] }) => pullMove(t.clientX, t.clientY), { passive: true });
addEventListener("touchend", pullEnd);
addEventListener("touchcancel", pullEnd);

// Another device hears of what was watched here soon, and the page of what was watched there when the
// app comes back to the front.
const syncNow = async () => (await engine).syncChanges();
setInterval(syncNow, 60000);
let caughtUp; // as in server.mjs
setInterval(async () => {
  const { sync, tellMal } = await engine;
  await (caughtUp ??= sync());
  tellMal();
}, 30000);
// App.swift, when MyAnimeList opens the app after the sign-in.
const signedIn = (address) => api("/api/mal", { method: "POST", body: address }).then(() => notify("Signed in to MyAnimeList."), notifyError);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) syncNow();
  else if (!closePlayer) dispatchEvent(new Event("focus"));
});
