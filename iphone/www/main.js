import { UA, episodes, fetchText, search, source } from "./provider.mjs";
import { via } from "./status.mjs";
import { pick } from "./subtitles.mjs";

const form = document.querySelector("form");
const video = document.querySelector("video");
const status = document.getElementById("status");
const list = document.getElementById("list");
const log = (text) => window.webkit?.messageHandlers.log.postMessage(text);
const say = (text) => { status.textContent = text; log(text); };
let hls = null;

// hls.js asks for the real addresses; this sends them through the app.
function loaderFor(referer) {
  return class extends Hls.DefaultConfig.loader {
    load(context, config, callbacks) {
      const real = context.url;
      // As in server.mjs: only the playlists want the embed site as referer.
      context.url = via(real, context.frag ? null : referer, UA);
      super.load(context, config, {
        ...callbacks,
        onSuccess: (response, stats, ctx, details) => {
          // The entries of a playlist are relative to its own address.
          response.url = ctx.url = real;
          callbacks.onSuccess(response, stats, ctx, details);
        },
      });
    }
  };
}

async function play(show, episode) {
  say(`Loading ${show.title}, episode ${episode.ep}...`);
  hls?.destroy();
  video.replaceChildren();
  const found = await source(episode.epId);
  const subtitle = pick(found.subtitles, "English");
  if (subtitle) {
    // The video plays without them when they do not come.
    const vtt = await fetchText(subtitle.src, found.referer).catch((err) => log(`subtitles: ${err.message}`));
    if (vtt) addSubtitles(vtt, subtitle.lang);
  }
  video.addEventListener("playing", () => say(`${show.title}, episode ${episode.ep}`), { once: true });
  watch(found.master, found.referer);
}

function addSubtitles(vtt, lang) {
  const track = document.createElement("track");
  track.kind = "subtitles";
  track.label = lang;
  track.src = URL.createObjectURL(new Blob([vtt], { type: "text/vtt" }));
  video.append(track);
  // `default` is not enough: the iPhone follows its own caption settings and leaves the track off.
  // It decides again when the video starts.
  const show = () => { track.track.mode = "showing"; };
  show();
  track.addEventListener("load", show);
  video.addEventListener("playing", show, { once: true });
}

function watch(master, referer) {
  video.hidden = false;
  if (!Hls.isSupported()) throw new Error("This iPhone needs iOS 17.1 or newer.");
  hls = new Hls({
    loader: loaderFor(referer),
    // Start in the best quality, as for a fast connection, rather than measure it with the worst one.
    abrEwmaDefaultEstimate: 20e6,
    testBandwidth: false,
  });
  hls.on(Hls.Events.ERROR, (_, data) => {
    log(`hls: ${data.type} ${data.details} ${data.response?.code ?? ""} ${data.error?.message ?? ""}`);
    if (data.fatal) say(`The video stopped: ${data.details} (${data.response?.code ?? data.error?.message ?? "no details"}).`);
  });
  hls.loadSource(master);
  hls.attachMedia(video);
}

const attempt = (work) => work.catch((err) => say(`It did not work: ${err.message}`));

async function open(show) {
  say(`Loading the episodes of ${show.title}...`);
  const all = await episodes(show.id);
  list.className = "episodes";
  list.replaceChildren(...all.map((episode) => {
    const button = document.createElement("button");
    button.textContent = episode.ep;
    button.addEventListener("click", () => {
      list.querySelector(".on")?.classList.remove("on");
      button.classList.add("on");
      scrollTo(0, 0);
      attempt(play(show, episode));
    });
    return button;
  }));
  say(`${show.title}: ${all.length} episodes`);
}

async function find(query) {
  say("Searching...");
  const shows = await search(query);
  list.className = "shows";
  list.replaceChildren(...shows.map((show) => {
    const button = document.createElement("button");
    const cover = document.createElement("img");
    if (show.cover) cover.src = via(show.cover, null, UA);
    button.append(cover, show.title);
    button.addEventListener("click", () => attempt(open(show)));
    return button;
  }));
  say(shows.length ? `${shows.length} shows` : "Nothing found.");
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  form.firstElementChild.blur();
  attempt(find(form.firstElementChild.value.trim()));
});

// The build test: taps the first show and its first episode, and notes how the video goes.
const test = new URLSearchParams(location.search).get("test");
if (test?.startsWith("https:")) {
  addSubtitles("WEBVTT\n\n00:00.000 --> 05:00.000\nThis is a subtitle", "English");
  watch(test, null);
  setTimeout(() => { try { video.webkitEnterFullscreen(); } catch (err) { log(`fullscreen: ${err.message}`); } }, 20000);
}
else if (test) {
  log(`ManagedMediaSource ${typeof ManagedMediaSource}, hls.js ${Hls.isSupported()}`);
  attempt(find(test).then(() => {
    list.firstElementChild.click();
    const wait = setInterval(() => {
      if (list.className !== "episodes") return;
      clearInterval(wait);
      list.firstElementChild.click();
    }, 500);
  }));
}
if (test) setInterval(() => log(`time ${video.currentTime.toFixed(1)} size ${video.videoWidth}x${video.videoHeight} ready ${video.readyState} paused ${video.paused} cues ${video.textTracks[0]?.cues?.length ?? 0} ${video.textTracks[0]?.mode} error ${video.error?.code ?? "none"}`), 3000);
