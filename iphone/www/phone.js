// What the iPhone has of its own, on top of app.js: the way back, touch, and the player.

// The way back, on the pages that no tab leads to.
const tabsBar = document.querySelector("nav");
const backButton = document.getElementById("back");
backButton.addEventListener("click", () => history.back());
const isTab = () => /^(#\/?|#\/(latest|popular|season)(\/.*)?)?$/.test(location.hash);
const drawBack = () => { backButton.hidden = isTab(); };
window.addEventListener("hashchange", drawBack);
drawBack();
// The tab that is already open goes to its top.
tabsBar.addEventListener("click", (e) => {
  if (e.target.closest("a")?.hash === (location.hash || "#/")) scrollTo({ top: 0, behavior: "smooth" });
});

// The keyboard and the suggestions go away with the search and with any other page.
searchForm.addEventListener("submit", () => searchForm.q.blur());
window.addEventListener("hashchange", () => { searchForm.q.blur(); closeSuggestions(); });
// The suggestions end where the keyboard starts.
const see = () => document.documentElement.style.setProperty("--seen", `${visualViewport.height}px`);
visualViewport.addEventListener("resize", see);
see();
// What a show is about opens whole with a tap, so that the episodes are near.
view.addEventListener("click", (e) => e.target.closest(".synopsis")?.classList.toggle("whole"));

// Holding a finger on a show or an episode opens what the right button opens on the PC.
menu.popover = "manual"; // or lifting the finger would close it; app.js closes it on a tap outside
let holding = null;
let held = false;
let hold = null; // where the finger came down
const letGo = () => clearTimeout(holding);
// No finger is still, so only a real move is not a hold.
const moved = ({ touches: [t] }) => { if (Math.hypot(t.clientX - hold.x, t.clientY - hold.y) > 10) letGo(); };
const lift = (e) => {
  letGo();
  if (held && e.cancelable) e.preventDefault(); // it was not a tap
};
document.addEventListener("touchstart", (e) => {
  letGo();
  held = false;
  const { target, touches: [{ clientX, clientY }, second] } = e;
  hold = { x: clientX, y: clientY };
  // On what was touched: the document hears nothing more when the page is drawn again under the finger.
  target.addEventListener("touchmove", moved, { passive: true });
  target.addEventListener("touchcancel", letGo);
  target.addEventListener("touchend", lift, { passive: false });
  if (second || target.closest("input, select, #menu, #rate, #player")) return;
  holding = setTimeout(() => {
    held = true;
    target.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2, clientX, clientY }));
  }, 350);
}, { passive: true });
// Nor does the finger that held it play what is under it now.
document.addEventListener("click", (e) => {
  if (!held || !e.isTrusted) return;
  e.preventDefault();
  e.stopImmediatePropagation();
}, true);

// In Continue watching, a finger to the left opens the page of the show, and to the right takes it out of the history.
const EDGE = 24; // from here to the edge, a finger to the right is how iOS goes back
const ASIDE = 18; // a thumb that scrolls goes in a curve, so a card moves only after this far, and almost straight
view.addEventListener("touchstart", (e) => {
  const { target, touches: [{ clientX, clientY }, second] } = e;
  const card = target.closest(".going article");
  if (!card || second || clientX < EDGE) return;
  const { id } = card.show;
  const far = card.offsetWidth * 0.35; // less than this, and it goes back to its place
  let by = 0;
  let under = null; // the drawer that shows where the card was
  let ours = false; // iOS scrolls by itself unless it is told early that this finger is not for that
  let other = false; // the page is scrolling instead
  const top = scrollY;
  const draw = (x, smooth) => {
    by = x;
    card.classList.toggle("back", Boolean(smooth));
    under.classList.toggle("back", Boolean(smooth));
    card.style.transform = x ? `translateX(${x}px)` : "";
    under.style.padding = x < 0 ? `0 0 0 ${card.offsetWidth + x}px` : `0 ${Math.max(0, card.offsetWidth - x)}px 0 0`; // the icon stays in the middle of what shows
  };
  const move = (m) => {
    const [t, more] = m.touches;
    const gone = t.clientX - clientX;
    const y = Math.abs(t.clientY - clientY);
    if (!under) {
      if (!ours) {
        if (other || held || Math.hypot(gone, y) < 8) return;
        other = more || !m.cancelable || Math.abs(gone) < 2.5 * y;
        if (other) return;
        ours = true;
      }
      m.preventDefault();
      other ||= y > 6 && Math.abs(gone) < 2.5 * y;
      if (other) { // it went up or down after all, and only this can scroll now
        letGo();
        held = true;
        scrollTo(0, top + clientY - t.clientY);
        return;
      }
      if (Math.abs(gone) < ASIDE) return;
      letGo();
      held = true; // lifting this finger is not a tap
      under = el("div", { className: "under", ariaHidden: "true" });
      for (const side of ["Left", "Top", "Width", "Height"]) under.style[side.toLowerCase()] = `${card[`offset${side}`]}px`;
      card.before(under);
      card.classList.add("dragged");
    }
    m.preventDefault();
    const x = gone - Math.sign(gone) * Math.min(ASIDE, Math.abs(gone)); // from its place, without a jump
    const name = x < 0 ? "info" : "trash";
    if (under.dataset.does !== name) {
      under.dataset.does = name;
      under.replaceChildren(icon(name));
    }
    draw(x);
    under.classList.toggle("far", Math.abs(x) >= far && Math.abs(x) > y);
  };
  const end = async (u) => {
    target.removeEventListener("touchmove", move);
    target.removeEventListener("touchend", end);
    target.removeEventListener("touchcancel", end);
    if (!under || !card.isConnected) return;
    const does = u.type === "touchend" && under.classList.contains("far") && under.dataset.does;
    if (does === "info") location.hash = `#/anime/${id}`;
    if (does === "trash") {
      draw(card.offsetWidth + 8, true);
      await new Promise((done) => setTimeout(done, 200));
      await forgetShow(id, shelf.shows[id]);
      if (!card.isConnected) return;
    }
    draw(0, true); // also when it could not be removed
    setTimeout(() => { under.remove(); card.classList.remove("dragged", "back"); }, 200);
  };
  // On what was touched, as above.
  target.addEventListener("touchmove", move, { passive: false });
  target.addEventListener("touchend", end);
  target.addEventListener("touchcancel", end);
}, { passive: true });

// A finger to the side on the banner brings the next one.
let swipe = null;
view.addEventListener("pointerdown", (e) => { swipe = e.target.closest(".stage") && { x: e.clientX, y: e.clientY }; });
view.addEventListener("pointerup", (e) => {
  const from = swipe;
  swipe = null;
  const by = from && e.clientX - from.x;
  if (!by || Math.abs(by) < 50 || Math.abs(by) < 2 * Math.abs(e.clientY - from.y)) return;
  view.querySelector(`.stage .side.${by < 0 ? "right" : "left"}`)?.click();
  view.addEventListener("click", (c) => { c.preventDefault(); c.stopPropagation(); }, { capture: true, once: true });
  setTimeout(() => view.dispatchEvent(new MouseEvent("click")), 50); // takes that off when no click came
});

// The player, with the rules of player.lua.
const LAST = 90; // without the time of the ending: seconds from the end in which "Next episode" shows
const SKIP_SHOWN = 10; // seconds "Skip opening" stays up by itself; after that, with the controls
const TAIL = 10; // an ending this close to the end of the video has nothing after it to skip to
const AWAY = 3000; // without a touch, until the controls go away
const JUMP = 10;
const PLAYER_ICONS = {
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  pause: '<path d="M6.5 5h3.5v14H6.5zM14 5h3.5v14H14z" fill="currentColor" stroke="none"/>',
  play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor"/>',
  next: '<path d="M6 5v14l10-7z" fill="currentColor"/><path d="M19 5v14"/>',
  subtitles: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M7 15h1.5M11 15h6M7 11.5h6M15.5 11.5h1.5"/>',
};
// "rewind-backward-10" and "rewind-forward-10" of Tabler Icons (MIT)
PLAYER_ICONS.back = '<path d="M7 9l-3 -3l3 -3M15.997 17.918a6.002 6.002 0 0 0 -.997 -11.918h-11M6 14v6M9 15.5v3a1.5 1.5 0 0 0 3 0v-3a1.5 1.5 0 0 0 -3 0"/>';
PLAYER_ICONS.forward = '<path d="M17 9l3 -3l-3 -3M8 17.918a5.997 5.997 0 0 1 -5 -5.918a6 6 0 0 1 6 -6h11M12 14v6M15 15.5v3a1.5 1.5 0 0 0 3 0v-3a1.5 1.5 0 0 0 -3 0"/>';
const playerIcon = (name) => el("span", { className: "icon", innerHTML: `<svg viewBox="0 0 24 24" aria-hidden="true">${PLAYER_ICONS[name]}</svg>` });
const time = (s) => {
  const [h, m, sec] = [Math.floor(s / 3600), Math.floor(s / 60) % 60, Math.floor(s) % 60];
  return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(sec).padStart(2, "0")}`;
};

// WebVTT to [{ from, to, text, top }].
function readCues(vtt) {
  const seconds = (stamp) => stamp.split(":").reduce((sum, part) => sum * 60 + Number(part), 0);
  return vtt.replace(/\r/g, "").split(/\n{2,}/).flatMap((block) => {
    const m = block.match(/([\d:.]+) +--> +([\d:.]+)[^\n]*\n([\s\S]+)/);
    return m ? [{ from: seconds(m[1]), to: seconds(m[2]), text: m[3].replace(/\{[^}]*\}/g, "").trim(), top: /\{\\an[789]\}/.test(m[3]) }] : [];
  });
}

// What source() answered for the last episode asked for, or for the one most likely next, which is asked
// for before the tap. Only for a moment, since the addresses may expire.
const READY = 3 * 60 * 1000;
let ready = null; // { key, at, file }, where file is a promise
function sourceOf(epId, dub) {
  const key = `${epId} ${dub}`;
  const ask = () => engine.then(({ source }) => source(epId, dub));
  if (ready?.key !== key || Date.now() - ready.at > READY) {
    const mine = ready = { key, at: Date.now(), file: ask(), done: false };
    mine.file.then(() => { mine.done = true; }, () => { if (ready === mine) ready = null; });
    return mine.file;
  }
  const { file } = ready;
  if (ready.done) return file;
  // One asked for before the tap may be stuck since the connection changed: after a while it is asked again.
  const mine = ready;
  const again = wait(2000).then(() => (mine.done ? file : ask()));
  return Promise.any([file, again]).catch((err) => { throw err.errors[1]; });
}
// Gets an episode ready to play, up to the list of the pieces of its video when it has a single quality.
async function prepare(epId, dub) {
  try {
    const file = await sourceOf(epId, dub);
    const lists = (file.playlist ?? "").split(/\r?\n/).filter((line) => line && !line.startsWith("#"));
    if (lists.length !== 1 || file.pieces) return;
    const url = new URL(lists[0], file.master).href;
    const res = await fetch(url, { headers: headersFor(file, (await engine).UA) });
    const text = await res.text();
    if (res.ok && text.startsWith("#EXTM3U")) file.pieces = { url, text };
  } catch (err) {
    tell("log", `prepare: ${err}`); // the tap asks again
  }
}
// The same for the episode that a button to go on with a show opens.
async function prepareNext(id, ep) {
  const known = episodeCache[id];
  const list = known ?? (await getEpisodes(id).catch(() => []));
  // Asked for before anyone wanted it, so it must not be what a tap finds days later.
  if (!known) setTimeout(() => { if (episodeCache[id] === list) delete episodeCache[id]; }, READY);
  const entry = list.find((e) => Number(e.ep) === ep);
  if (!entry && !known) delete episodeCache[id]; // it may be there by the tap
  if (entry && !closePlayer) prepare(entry.epId, wantsDub(id));
}

// Without the site of the player as referer some pieces of the video are refused.
const headersFor = ({ referer, backup }, UA) => ({ "User-Agent": UA, ...(referer && { Referer: referer }), ...(backup && { Origin: new URL(referer).origin }) });
// hls.js asks for the real addresses; this sends them through the app, except for what is already here.
function loaderFor(file, UA) {
  return class extends Hls.DefaultConfig.loader {
    load(context, config, callbacks) {
      const real = context.url;
      const text = real === file.master ? file.playlist : real === file.pieces?.url ? file.pieces.text : null;
      if (text) {
        Promise.resolve().then(() => {
          const { stats } = this;
          if (!stats) return; // closed meanwhile
          stats.loading.start = stats.loading.first = stats.loading.end = performance.now();
          stats.loaded = stats.total = text.length;
          callbacks.onSuccess({ url: real, data: text }, stats, context, null);
        });
        return;
      }
      context.url = via(real, { headers: headersFor(file, UA) });
      super.load(context, config, {
        ...callbacks,
        onSuccess: (response, stats, ctx, details) => {
          response.url = ctx.url = real; // what a playlist lists is relative to its own address
          callbacks.onSuccess(response, stats, ctx, details);
        },
      });
    }
  };
}

let closePlayer = null;
async function openPlayer(id, title, first, restart) {
  closePlayer?.();
  const { UA, explain, missingTimes, pick: choose, save, startOf, subtitleText } = await engine;
  const dubWanted = wantsDub(id);
  let wanted = subsBox.value; // the language to open episodes with; another one picked here stays until it closes
  let chose = false; // subtitles picked here, which stay as they are for the next episodes
  let failed = false; // "Try again" is on screen
  let episode = first;
  let next = null;
  let file = null; // what source() answered
  let times = {};
  let cues = [];
  let lang = null; // on screen now
  let stream = null;
  let turn = 0; // only the last episode asked for goes on loading
  let retries = 0;
  let early = false; // the address was asked for before the tap, and nothing of it played yet

  const video = el("video", { playsInline: true, autoplay: true });
  const lines = el("div", { className: "lines" });
  const message = el("p", { className: "message" });
  const name = el("b", { textContent: pickName(title, originals[id]) });
  const number = el("small");
  const nextButton = button("", "Next episode", () => load(next), playerIcon("next"));
  const subsName = el("span");
  const subsButton = button("subs-button", "Subtitles", () => openList(), playerIcon("subtitles"), subsName);
  const playPause = button("big", "Pause", () => toggle(), playerIcon("pause"));
  const now = el("time");
  const length = el("time");
  const played = el("i");
  const loaded = el("i", { className: "loaded" });
  const knob = el("b");
  const bubble = el("span");
  const slider = el("div", { className: "slide", role: "slider", ariaLabel: "Position" }, el("div", {}, loaded, played, knob, bubble));
  const actions = el("div", { className: "actions" });
  const list = el("div", { className: "sheet", hidden: true });
  const box = el("div", { id: "player" }, video, el("div", { className: "dim" }), el("div", { className: "picture" }, lines),
    el("div", { className: "up" }, button("", "Close", () => close(), playerIcon("close")), el("div", {}, name, number), nextButton, subsButton),
    el("div", { className: "middle" }, button("", "Back 10 seconds", () => { jump(-JUMP); wake(); }, playerIcon("back")), playPause,
      button("", "Forward 10 seconds", () => { jump(JUMP); wake(); }, playerIcon("forward"))),
    message, actions, el("div", { className: "down" }, now, slider, length), list);
  document.body.append(box);
  document.documentElement.classList.add("playing");
  toast.hidden = true;
  tell("player", true);

  // The controls go away by themselves while it plays.
  let resting;
  let dragging = null; // the part of the video the finger is on
  const wake = (on = true) => {
    box.classList.toggle("awake", on);
    clearTimeout(resting);
    if (on) resting = setTimeout(() => (video.paused || dragging !== null || !list.hidden || !message.hidden ? wake() : wake(false)), AWAY);
    draw();
  };
  const toggle = () => {
    if (video.ended) video.currentTime = 0;
    if (video.paused) video.play();
    else video.pause();
    wake();
  };
  const jump = (by) => { video.currentTime = Math.max(0, Math.min(video.duration || 0, video.currentTime + by)); };

  // One tap shows or hides the controls, two on a side go back or forward.
  // Two taps do not bring the controls: a number on that side says how far it went.
  let tapped = { at: 0, side: 0, by: 0 };
  const quiet = () => performance.now() - tapped.at < 1500 && tapped.by;
  const far = el("p", { className: "far", hidden: true });
  box.append(far);
  box.addEventListener("click", (e) => {
    if (!list.hidden) {
      if (!list.contains(e.target) && !subsButton.contains(e.target)) { list.hidden = true; wake(); }
      return;
    }
    if (e.target.closest("button, .slide, .message")) return;
    const at = performance.now();
    const side = (e.clientX - innerWidth / 2) / innerWidth; // -.5 to .5
    if (at - tapped.at < 320 && Math.abs(side) > 0.15 && side * tapped.side > 0) {
      const by = Math.sign(side) * JUMP;
      if (!tapped.by) wake(tapped.awake); // as it was before the first tap
      tapped = { ...tapped, at, by: tapped.by + by };
      jump(by);
      far.textContent = `${by > 0 ? "+" : "−"}${Math.abs(tapped.by)}`;
      far.className = `far ${by > 0 ? "right" : "left"}`;
      far.hidden = false;
      clearTimeout(far.timer);
      far.timer = setTimeout(() => { far.hidden = true; }, 700);
      return;
    }
    tapped = { at, side, by: 0, awake: box.classList.contains("awake") };
    wake(!tapped.awake);
  });

  const partOf = (e) => {
    const r = slider.firstElementChild.getBoundingClientRect();
    return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
  };
  slider.addEventListener("pointerdown", (e) => {
    if (!video.duration) return;
    slider.setPointerCapture(e.pointerId);
    dragging = partOf(e);
    wake();
  });
  slider.addEventListener("pointermove", (e) => { if (dragging !== null) { dragging = partOf(e); draw(); } });
  const drop = (e) => {
    if (dragging === null) return;
    if (e.type === "pointerup") video.currentTime = dragging * video.duration;
    dragging = null;
    wake();
  };
  slider.addEventListener("pointerup", drop);
  slider.addEventListener("pointercancel", drop);

  const say = (text, ...buttons) => {
    message.replaceChildren(text, ...buttons);
    message.hidden = !text;
    box.classList.toggle("stuck", Boolean(text));
  };
  const fail = (text) => {
    failed = true;
    ready = null;
    say(text, button("", "Try again", () => load(episode, video.currentTime || undefined), "Try again"));
    wake();
  };

  let drawnActions = "";
  let drawnCue = null;
  function draw() {
    const { currentTime: at, duration } = video;
    const known = Number.isFinite(duration) && duration > 0;
    const part = dragging ?? (known ? at / duration : 0);
    box.classList.toggle("dragging", dragging !== null);
    now.textContent = time(known ? part * duration : 0);
    length.textContent = known ? time(duration) : "";
    played.style.width = knob.style.left = bubble.style.left = `${part * 100}%`;
    bubble.textContent = now.textContent;
    const ahead = known && video.buffered.length ? video.buffered.end(video.buffered.length - 1) / duration : 0;
    loaded.style.width = `${ahead * 100}%`;
    const shape = video.paused ? "play" : "pause";
    if (playPause.dataset.shape !== shape) {
      playPause.dataset.shape = shape;
      playPause.ariaLabel = video.paused ? "Play" : "Pause";
      playPause.replaceChildren(playerIcon(shape));
    }

    const showing = lang ? cues.filter((c) => at >= c.from && at < c.to) : [];
    const key = showing.map((c) => c.from + c.text).join("|");
    if (key !== drawnCue) {
      drawnCue = key;
      lines.replaceChildren(...showing.map((c) => el("div", { className: c.top ? "top" : "" }, el("span", {}, new VTTCue(0, 1, c.text).getCueAsHTML()))));
    }

    nextButton.hidden = !next;
    // Skip and next, when it is their time.
    const playing = (which) => {
      const t = times[which];
      return t && known && !(t[2] && Math.abs(t[2] - duration) > 5) && at >= t[0] && at < t[1] - 1 ? t : null;
    };
    const [op, ed] = [playing("op"), playing("ed")];
    const wantedActions = !known ? [] : [
      op && (box.classList.contains("awake") || at < op[0] + SKIP_SHOWN) && "Skip opening",
      ed && ed[1] < duration - TAIL && "Skip ending",
      next && (ed || duration - at <= LAST) && "Next episode",
    ].filter(Boolean);
    if (wantedActions.join() !== drawnActions) {
      drawnActions = wantedActions.join();
      const run = {
        "Skip opening": () => { video.currentTime = times.op[1]; },
        "Skip ending": () => { video.currentTime = times.ed[1]; },
        "Next episode": () => load(next),
      };
      if (wantedActions.includes("Next episode")) prepare(next.epId, dubWanted);
      actions.replaceChildren(...wantedActions.map((text) => button(text === "Next episode" ? "primary" : "", text, run[text], text)));
    }
  }
  let frame;
  const loop = () => { draw(); frame = requestAnimationFrame(loop); };

  const showLang = () => {
    subsButton.hidden = !file?.subtitles.length;
    subsName.textContent = lang ?? "Off";
  };
  async function useSubtitles(chosen, mine) {
    lang = chosen?.lang ?? null;
    cues = [];
    showLang();
    if (!chosen) return;
    // The video plays without them when they do not come.
    const vtt = await subtitleText(chosen.src, file).catch((err) => { tell("log", `subtitles: ${err.message}`); return null; });
    if (mine !== turn || lang !== chosen.lang) return;
    if (vtt) cues = readCues(vtt);
    else {
      lang = null;
      showLang();
      hint("The subtitles did not open.");
    }
  }
  function openList() {
    if (!list.hidden) { list.hidden = true; return; }
    const row = (sub, text) => {
      const on = (sub?.lang ?? null) === lang;
      return button(on ? "on" : "", text, () => {
        list.hidden = true;
        wanted = sub?.lang ?? null;
        chose = true;
        useSubtitles(sub, turn);
        wake();
      }, ...(on ? [icon("check")] : []), el("span", { textContent: text }));
    };
    list.replaceChildren(el("h2", { textContent: "Subtitles" }), row(null, "Off"),
      ...[...file.subtitles].sort((a, b) => a.lang.localeCompare(b.lang)).map((s) => row(s, s.lang)));
    list.hidden = false;
    list.querySelector(".on")?.scrollIntoView({ block: "center" });
    wake();
  }
  // A line for a moment, over the picture.
  let hinting;
  function hint(text) {
    box.querySelector(".hint")?.remove();
    clearTimeout(hinting);
    const p = el("p", { className: "hint", textContent: text });
    box.append(p);
    hinting = setTimeout(() => p.remove(), 5000);
  }

  const store = () => {
    if (video.duration > 0 && stream && video.currentTime > 0) save(id, title, episode.ep, video.currentTime, video.duration, times.ed);
  };
  const saving = setInterval(() => { if (!video.paused) store(); }, 5000);
  const hidden = () => { if (document.hidden) store(); };
  document.addEventListener("visibilitychange", hidden);

  // `from`: the second to start at, when it is not where the episode was left.
  async function load(entry, from) {
    const mine = ++turn;
    store();
    stream?.destroy();
    stream = null;
    retries = 0;
    failed = false;
    [episode, next, file, times, cues, lang] = [entry, null, null, {}, [], null];
    number.textContent = `Episode ${entry.ep}`;
    showLang();
    say("Loading...");
    wake();
    try {
      const asked = entry.test ?? sourceOf(entry.epId, dubWanted);
      early = !entry.test && Date.now() - ready.at > 5000;
      const found = await asked;
      if (mine !== turn) return;
      file = found;
      const silent = file.dub && wanted === "English" && !chose; // English subtitles are off over English voices
      const subtitle = wanted && choose(file.subtitles, wanted);
      useSubtitles(silent ? null : subtitle, mine);
      const missing = dubWanted && !file.dub ? noDub(entry.ep) : !chose && missingSubtitles(subtitle?.lang);
      if (missing) hint(missing);
      lines.style.setProperty("--line", `${100 - (subtitleLines[title] ?? 95)}%`);
      watch(from ?? startOf(id, entry.ep));
      times = file.times;
      missingTimes(id, entry.ep, times).then((all) => { if (mine === turn) times = all; }, () => {});
      getEpisodes(id).then((all) => {
        const at = all.findIndex((e) => e.ep === entry.ep);
        if (mine === turn && at >= 0) next = all[at + 1] ?? null;
      }, () => {});
    } catch (err) {
      if (mine !== turn) return;
      tell("log", `open: ${err.stack ?? err}`);
      const { text } = await explain(err);
      if (mine === turn) fail(text);
    }
  }
  function watch(start) {
    if (!Hls.isSupported()) throw new Error("anichip needs iOS 17.4 or newer.");
    stream = new Hls({
      loader: loaderFor(file, UA),
      startPosition: start || -1,
      // Start in the best quality, as for a fast connection, rather than measure it with the worst one.
      abrEwmaDefaultEstimate: 20e6,
      testBandwidth: false,
    });
    const mine = stream;
    stream.on(Hls.Events.ERROR, (_, data) => {
      tell("log", `hls: ${data.type} ${data.details} ${data.response?.code ?? ""} ${data.error?.message ?? ""}`);
      if (mine !== stream) return;
      if (early && data.type === Hls.ErrorTypes.NETWORK_ERROR && data.details !== "aborted") { // it may have expired meanwhile
        ready = null;
        return load(episode, start);
      }
      if (!data.fatal) return;
      if (retries++ < 2) {
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR) return mine.recoverMediaError();
        if (!/manifest/i.test(data.details)) return setTimeout(() => mine === stream && mine.startLoad(video.currentTime || start || -1), 1500);
      }
      fail("The video stopped.");
    });
    // A dub may come as one of two audio tracks of the same video.
    stream.on(Hls.Events.AUDIO_TRACKS_UPDATED, (_, { audioTracks }) => {
      const english = audioTracks.findIndex((t) => t.lang?.startsWith("en"));
      if (file.dub && english >= 0) mine.audioTrack = english;
    });
    stream.loadSource(file.master);
    stream.attachMedia(video);
    video.play().catch(() => {}); // refused without a tap: the button is there
  }
  const loading = (on) => { if (!failed) say(on ? "Loading..." : ""); };
  video.addEventListener("playing", () => { retries = 0; early = false; loading(false); if (!quiet()) wake(); tell("awake", true); });
  video.addEventListener("waiting", () => { if (stream && !video.ended) loading(true); });
  video.addEventListener("seeked", () => { if (video.readyState > 2) loading(false); });
  video.addEventListener("canplay", () => loading(false));
  // The screen may go dark by itself while nothing plays.
  video.addEventListener("pause", () => { store(); wake(); tell("awake", false); });
  video.addEventListener("ended", () => { wake(); tell("awake", false); });

  function close() {
    store();
    turn++;
    stream?.destroy();
    stream = null;
    clearInterval(saving);
    clearTimeout(resting);
    cancelAnimationFrame(frame);
    document.removeEventListener("visibilitychange", hidden);
    box.remove();
    document.documentElement.classList.remove("playing");
    closePlayer = null;
    tell("player", false);
    window.dispatchEvent(new Event("focus")); // app.js draws the new position, as when mpv closes
  }
  closePlayer = close;
  loop();
  await load(first, restart ? 0 : undefined);
}
// Every button that plays comes here in place of mpv.
playInMpv = (id, title, episode, restart = false) => openPlayer(id, title, episode, restart);

// Everything is in place: App.swift keeps these pages.
api("/api/progress").then(() => tell("started", true));

// The app stays open for days, so it asks for a new version now and then.
let askedUpdate = Date.now();
// It takes a few seconds and the pages load again, so not over an episode, a menu or something being typed.
const inUse = () => Boolean(closePlayer || document.querySelector(":popover-open, input:focus, select:focus"));
updateAlone = async () => {
  if (inUse()) return void (askedUpdate = 0); // the next time the app is back on screen
  const [text, start] = updateBox.children;
  const was = text.textContent;
  text.textContent = "Updating";
  start.hidden = true;
  updateBox.hidden = false;
  try {
    await api("/api/update", { method: "POST" });
    if (!inUse()) return location.reload();
    tell("started", true); // these pages go on, and App.swift opens the new ones the next time
    askedUpdate = Infinity;
  } catch (err) {
    tell("log", `update: ${err.message}`);
    throw err;
  } finally {
    text.textContent = was;
    start.hidden = false;
    updateBox.hidden = true;
  }
};
document.addEventListener("visibilitychange", () => {
  if (document.hidden || !updateBox.hidden || Date.now() - askedUpdate < 3 * 60 * 60 * 1000) return;
  askedUpdate = Date.now();
  offerUpdate().catch(() => {});
});

// The build test starts the app with "-test <address of a video>": it goes through the pages, then
// plays that, since the site of the episodes refuses GitHub's computers.
const testVideo = new URLSearchParams(location.search).get("test");
if (testVideo) {
  window.addEventListener("error", (e) => tell("log", `error: ${e.message}`));
  window.addEventListener("unhandledrejection", (e) => tell("log", `rejected: ${e.reason?.stack ?? e.reason}`));
}
if (testVideo === "update") { // the other test: every update goes in by itself
  setTimeout(async () => {
    const { current, version } = await api("/api/update");
    tell("log", `runs ${current}, offered ${version ?? "nothing"}`);
  }, 3000);
  setInterval(() => { if (!toast.hidden) tell("log", `says: ${toast.textContent}`); }, 1000);
} else if (testVideo === "widget") { // widget.js does it
} else if (testVideo === "alerts") { // and the one of the notifications
  setTimeout(() => {
    const now = Date.now() / 1000;
    const url = "https://raw.githubusercontent.com/RafaelChipitelli/anichip/iphone-test/iphone/test.vtt";
    const plan = [["Found", 9000, url, "This is a sub.{0,2}title"], ["Not there", 9000, url, "nowhere"], ["Soon", 20], ["On time", 8]]
      .map(([title, wait, url, find]) => ({ id: title, title, ep: "5", aired: now - 60, at: now + wait, url, find }));
    plan[1].at = now + 600;
    tell("save", { name: "alerts.json", text: JSON.stringify(plan) });
    tell("alerts", true);
    setTimeout(() => tell("check", true), 3000);
  }, 3000);
} else if (testVideo) {
  setInterval(() => {
    const video = document.querySelector("#player video");
    tell("log", `${location.hash} ${view.innerText.length} letters, ${view.querySelectorAll("img").length} images${video ? `, video ${video.currentTime.toFixed(1)} ${video.videoWidth}x${video.videoHeight}, subtitle "${document.querySelector("#player .lines").textContent}"` : ""}, screen ${innerWidth}x${innerHeight}`);
  }, 3000);
  // A whole history goes to GitHub in one request (sync.mjs). Without a key the answer is 401 or 404.
  setTimeout(() => fetch("https://api.github.com/repos/x/y/contents/z", { method: "PUT", body: "+".repeat(400000) })
    .then((r) => tell("log", `large request: ${r.status}`), (err) => tell("log", `large request: ${err}`)), 8000);
  setTimeout(() => refresh().then(() => tell("log", "refreshed")), 13000);
  setTimeout(() => { location.hash = "#/show/52991"; }, 20000);
  setTimeout(() => openPlayer("test-1", "Test video", { ep: "1", test: { master: testVideo, referer: null, dub: false, times: { op: [2, 60] },
    subtitles: [{ lang: "English", src: "https://raw.githubusercontent.com/RafaelChipitelli/anichip/iphone-test/iphone/test.vtt" }] } }), 40000);
}
