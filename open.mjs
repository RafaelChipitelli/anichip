// What the desktop icon runs: starts the server if it is not running yet and opens the app in
// its own window. The server stays on in the background, so mpv positions keep being saved.
import { spawn } from "node:child_process";
import { existsSync, openSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 8787);
const APP = `http://127.0.0.1:${PORT}/`;
const LOG = join(ROOT, ".data", "server.log");
const BROWSERS = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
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
// There is no terminal to show an error in, so open the log instead.
if (up) start(BROWSERS.find(existsSync), [`--app=${APP}`]);
else start("notepad.exe", [LOG]);
