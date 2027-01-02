// What the desktop icon runs: starts the server if it is not running yet and opens the app in
// its own window (window/anichip.cs), or in a window of Chrome or Edge where there is none. The server stays on in the background, so mpv positions keep being saved.
import { spawn } from "node:child_process";
import { existsSync, openSync } from "node:fs";
import { join } from "node:path";
import { DATA, ROOT } from "./paths.mjs";
import { install, isReady } from "./ready.mjs";

const PORT = Number(process.env.PORT ?? 8787);
const APP = `http://127.0.0.1:${PORT}/`;
const LOG = join(DATA, "server.log");
const BROWSERS = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
];

// A browser profile of its own: without the person's Google photo on the taskbar icon, their
// extensions or what they typed on other sites.
const FOLDER = join(DATA, "browser");
const PROFILE = [`--user-data-dir=${FOLDER}`, "--no-first-run", "--no-default-browser-check", "--disable-sync", "--disable-features=Translate"];

const isUp = () => fetch(APP, { signal: AbortSignal.timeout(1000) }).then((r) => r.ok, () => false);
// An episode is open. Asked with the session that the page gets.
async function isBusy() {
  try {
    const signal = AbortSignal.timeout(3000);
    const [cookie] = (await fetch(APP, { signal })).headers.getSetCookie();
    return (await (await fetch(`${APP}api/update?busy`, { signal, headers: { cookie: cookie.split(";")[0] } })).json()).busy;
  } catch {
    return true;
  }
}
const start = (command, args, options) => spawn(command, args, { detached: true, stdio: "ignore", ...options }).unref();

const noWindow = process.argv.includes("--no-window");
let appWindow = null;
let up = await isUp();
// A new version got while the app was open goes in now, in its own small window, and opens the app.
if (!noWindow && !process.argv.includes("--browser") && isReady()) {
  if (!(up && await isBusy()) && await install("/SILENT", "/NOCANCEL", "/window=yes").then(() => true, () => false)) process.exit();
}
if (!up) {
  const log = openSync(LOG, "w");
  start(process.execPath, [join(ROOT, "server.mjs")], { cwd: ROOT, windowsHide: true, stdio: ["ignore", log, log] });
}
// Without waiting for the server, which the window does by itself once it is ready to show the page.
if (!noWindow && !process.argv.includes("--browser")) appWindow = await openWindow();
for (const end = Date.now() + 10000; !up && Date.now() < end;) {
  await new Promise((resolve) => setTimeout(resolve, 30));
  up = await isUp();
}
// After an update the window is still open, waiting for the server.
if (up && noWindow) process.exit();
// There is no terminal to show an error in, so open the log instead.
if (!up) {
  appWindow?.kill();
  start("notepad.exe", [LOG]);
} else if (!appWindow) {
  const browser = BROWSERS.find(existsSync);
  if (browser) start(browser, [`--app=${APP}`, ...PROFILE]);
  else start("explorer.exe", [APP]); // the default browser, in a normal tab
}

// Null when there is no anichip.exe (a checkout) or Windows blocks it.
async function openWindow() {
  try {
    const child = spawn(join(ROOT, "anichip.exe"), [APP, FOLDER], { detached: true, stdio: "ignore" });
    await new Promise((resolve, reject) => child.once("spawn", resolve).once("error", reject));
    child.unref();
    return child;
  } catch {
    return null;
  }
}
