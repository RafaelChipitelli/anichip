// What the pages of app.js have of their own on a phone.

// The pictures of the banners are wide and the phone is narrow, so each one is moved to where its
// characters are: the part with the most skin with lines in it (faces), then the most detail.
const WINDOW = 0.6; // the part of a 16:9 picture that fits, see .art in phone.css
const places = new Map(); // address -> a promise of object-position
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
  if (!places.has(url)) places.set(url, placeOf(url).catch((err) => { tell("log", `place: ${err}`); return "50%"; }));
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
      if (node.matches("#view > .hero")) {
        const { malId } = showOf(node);
        if (malId) largerArt(node, malId);
      }
    }
  }
  drawStar();
}).observe(view, { childList: true, subtree: true });
drawStar();

// Marking an episode marks the ones before it too, so that can be taken back.
const changeOnly = change;
change = async (path, params) => {
  const count = () => Object.values(shelf.shows[params.id]?.eps ?? {}).filter((e) => e.done).length;
  const before = count();
  const done = await changeOnly(path, params);
  const by = count() - before;
  if (done && path === "/api/mark" && Math.abs(by) > 1) {
    notify(by > 0 ? `${by} episodes marked as watched.` : `${-by} episodes are not watched anymore.`, false, () => changeOnly("/api/unmark", { id: params.id }));
  }
  return done;
};
// A movie has no episodes.
const playButtonOnly = playButton;
playButton = (id, show, next) => {
  const b = playButtonOnly(id, show, next);
  for (const text of b.childNodes) if (show.meta?.movie && text.nodeType === 3) text.data = text.data.replace(/episode \d+/, "movie");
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

// Another device hears of what was watched here soon, and the page of what was watched there when the
// app comes back to the front.
const syncNow = async () => (await engine).syncChanges();
setInterval(syncNow, 60000);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) syncNow();
  else if (!closePlayer) dispatchEvent(new Event("focus"));
});
