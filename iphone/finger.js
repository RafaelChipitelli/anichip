// Only for preview.mjs: the mouse drags what scrolls and throws it, as a finger does on the iPhone,
// where iOS takes care of it.
const SLOWS = 0.998; // of the speed left after each millisecond, as on iOS
let press = null; // { x, y, box, across, trail }
let coasting = 0;
let dragged = false;

const scrolls = (node, across) => {
  for (let n = node; n && n !== document.body; n = n.parentElement) {
    const room = across ? n.scrollWidth - n.clientWidth : n.scrollHeight - n.clientHeight;
    if (room > 1 && /auto|scroll/.test(getComputedStyle(n)[across ? "overflowX" : "overflowY"])) return n;
  }
  return across || document.documentElement.classList.contains("playing") ? null : document.scrollingElement;
};
const move = ({ box, across }, by) => {
  const key = across ? "scrollLeft" : "scrollTop";
  const before = box[key];
  box[key] += by;
  return box[key] !== before;
};

// The page gives a little when it is pulled down from its top.
const stretch = (by) => {
  const view = document.getElementById("view");
  view.style.transition = by ? "" : "translate .3s";
  view.style.translate = by ? `0 ${by}px` : "";
};

addEventListener("dragstart", (e) => e.preventDefault());
addEventListener("pointerdown", (e) => {
  cancelAnimationFrame(coasting);
  dragged = false;
  if (e.pointerType !== "mouse" || e.button || e.target.closest("input, select, .slide")) return;
  press = { x: e.clientX, y: e.clientY, node: e.target, trail: [] };
  pullStart(e.clientX, e.clientY, e.target);
  if (e.target.closest(".row-posters")) e.stopImmediatePropagation(); // app.js drags those, without the throw
}, true);
addEventListener("pointermove", (e) => {
  if (!press) return;
  if (!press.box) {
    const [dx, dy] = [e.clientX - press.x, e.clientY - press.y];
    if (Math.hypot(dx, dy) < 6) return;
    press.across = Math.abs(dx) > Math.abs(dy);
    press.box = scrolls(press.node, press.across);
    if (!press.box) { press = null; return; }
    dragged = true;
    press.at = press.across ? e.clientX : e.clientY;
  }
  const at = press.across ? e.clientX : e.clientY;
  press.trail.push({ at, when: e.timeStamp });
  move(press, press.at - at);
  if (!press.across && press.box === document.scrollingElement) {
    pullMove(e.clientX, e.clientY);
    stretch(scrollY > 0 ? 0 : Math.max(0, at - (press.top ??= at)) * 0.4);
  }
  press.at = at;
}, true);
addEventListener("pointerup", (e) => {
  const thrown = press?.box && press;
  pullEnd();
  stretch(0);
  press = null;
  if (!thrown) return;
  const recent = thrown.trail.filter((t) => e.timeStamp - t.when < 90);
  if (recent.length < 2) return; // it had stopped before it let go
  let speed = (recent[0].at - recent.at(-1).at) / Math.max(1, recent.at(-1).when - recent[0].when); // pixels a millisecond
  let last = performance.now();
  let rest = 0; // scrollTop may drop the part of a pixel
  const coast = (now) => {
    const ms = Math.max(0, now - last);
    last = now;
    rest += speed * ms;
    speed *= SLOWS ** ms;
    const whole = Math.trunc(rest);
    rest -= whole;
    if (Math.abs(speed) > 0.02 && (!whole || move(thrown, whole))) coasting = requestAnimationFrame(coast);
  };
  coasting = requestAnimationFrame(coast);
}, true);
addEventListener("pointercancel", () => { press = null; pullEnd(); stretch(0); });
addEventListener("click", (e) => {
  if (!dragged) return;
  dragged = false;
  e.preventDefault();
  e.stopImmediatePropagation();
}, true);
