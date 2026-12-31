// Where things are. The installer puts mpv next to the app; a checkout uses the one on the PATH
// and keeps its data in .data.
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = dirname(fileURLToPath(import.meta.url));
const packed = join(ROOT, "mpv", "mpv.exe");
export const installed = existsSync(packed);
// mpv.exe by name: plain "mpv" may pick mpv.com, which opens a terminal window next to the video.
export const MPV = installed ? packed : "mpv.exe";
// Outside the program's folder, so updating or removing the program keeps the watch history.
export const DATA = installed ? join(process.env.LOCALAPPDATA, "anichip") : join(ROOT, ".data");
mkdirSync(DATA, { recursive: true });
