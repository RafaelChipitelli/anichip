// What the desktop icon runs: starts the server if it is not running yet and opens the app in
// its own window. The server stays on in the background, so mpv positions keep being saved.
import { spawn } from "node:child_process";
import { existsSync, openSync } from "node:fs";
import { join } from "node:path";
import { DATA, ROOT } from "./paths.mjs";

const PORT = Number(process.env.PORT ?? 8787);
const APP = `http://127.0.0.1:${PORT}/`;
const LOG = join(DATA, "server.log");
const BROWSERS = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
];

const isUp = () => fetch(APP, { signal: AbortSignal.timeout(1000) }).then((r) => r.ok, () => false);
const start = (command, args, options) => spawn(command, args, { detached: true, stdio: "ignore", ...options }).unref();

let up = await isUp();
if (!up) {
  const log = openSync(LOG, "w");
  start(process.execPath, [join(ROOT, "server.mjs")], { cwd: ROOT, windowsHide: true, stdio: ["ignore", log, log] });
  for (let i = 0; i < 50 && !up; i++) {
    await new Promise((resolve) => setTimeout(resolve, 200));
    up = await isUp();
  }
}
const browser = BROWSERS.find(existsSync);
// After an update the window is still open, waiting for the server.
if (up && process.argv.includes("--no-window")) process.exit();
// There is no terminal to show an error in, so open the log instead.
if (up && browser) start(browser, [`--app=${APP}`]);
else if (up) start("explorer.exe", [APP]); // the default browser, in a normal tab
else start("notepad.exe", [LOG]);
