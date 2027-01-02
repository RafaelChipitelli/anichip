// What the widget shows: the shows with an episode to play, the last watched first, as in Continue watching.
// App.swift keeps them where the widget can read (Shared.swift); one from before the widget does not listen.
const WIDGET = 6;
async function fillWidget() {
  const library = await api("/api/progress");
  shelve(library);
  const shows = Object.entries(library.shows).filter(([id, show]) => !noteOf({ id, malId: show.malId }, show).state)
    .map(([id, show]) => ({ id, show, next: upNext(show) })).filter(({ show, next }) => next && show.meta?.cover)
    .sort((a, b) => b.show.updatedAt - a.show.updatedAt).slice(0, WIDGET);
  tell("widget", JSON.stringify(await Promise.all(shows.map(async ({ id, show, next }) => {
    const { malId, meta, eps } = show;
    const { duration } = eps[next.ep] ?? {};
    const left = next.part ? ` · ${Math.max(1, Math.round((duration - next.time) / 60))}m left` : "";
    const [art] = malId ? await api(`/api/backdrops?malId=${malId}`).catch(() => []) : [];
    return { id, title: nameOf(show), line: `Episode ${next.ep}${left}`, part: Math.min(1, next.part), art: art ?? meta.banner ?? meta.cover, cover: meta.cover };
  }))));
}
// The play button of the widget.
async function playShow(id) {
  closePlayer?.();
  const { shows } = await api("/api/progress");
  if (shows[id]) continueShow(id, shows[id]);
}
let filling;
function fillSoon(ms) {
  if (!window.webkit?.messageHandlers.widget) return;
  clearTimeout(filling);
  filling = setTimeout(() => fillWidget().catch((err) => tell("log", `widget: ${err}`)), ms);
}
fillSoon(6000);
addEventListener("focus", () => fillSoon(1500)); // the player closed, or the app is back
