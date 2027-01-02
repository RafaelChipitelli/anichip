// The installer of a new version that is already here, waiting for the next time the app opens
// (open.mjs). update.mjs gets it; apart from that file, since opening has to be quick.
import { spawn } from "node:child_process";
import { createHash, createPublicKey, verify } from "node:crypto";
import { existsSync, readFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { DATA, ROOT } from "./paths.mjs";

const KEY = createPublicKey({ key: Buffer.from("MCowBQYDK2VwAyEA6fRASEcz4Uy07losBx/xRxx1CPLgArhyk9dfRGx6x48=", "base64"), format: "der", type: "spki" });
export const FOLDER = join(DATA, "update");
export const SETUP = join(FOLDER, "anichip-setup.exe");
export const READY = join(FOLDER, "ready.json"); // the update.json of that installer, written once it is whole
const TRIED = join(FOLDER, "tried.json"); // the same, once it ran: an installer that fails is not run at every start
export const current = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).version;

// What update.json says, once the signature is checked.
export function signed({ version, sha256, signature }) {
  if (!verify(null, Buffer.from(`${version} ${sha256}`), KEY, Buffer.from(signature, "base64"))) {
    throw new Error("The update is not signed by anichip.");
  }
  return { version, sha256, isNew: version.localeCompare(current, "en", { numeric: true }) > 0 };
}
export const isWhole = (file, sha256) => createHash("sha256").update(file).digest("hex") === sha256;
const versionIn = (file) => {
  try {
    return JSON.parse(readFileSync(file, "utf8")).version;
  } catch {
    return null;
  }
};
export const readyVersion = () => versionIn(READY);
export const triedVersion = () => versionIn(TRIED);

// Whether there is one to install, checked again: it may have been here for days.
export function isReady() {
  if (!existsSync(READY)) return false;
  try {
    const { sha256, isNew } = signed(JSON.parse(readFileSync(READY, "utf8")));
    return isNew && isWhole(readFileSync(SETUP), sha256);
  } catch {
    return false;
  }
}
// Starts the installer, which ends the server, replaces the files and starts the new one.
export async function install(...options) {
  if (existsSync(READY)) renameSync(READY, TRIED);
  const child = spawn(SETUP, [...options, "/SUPPRESSMSGBOXES", "/NORESTART", "/update=yes", `/DIR=${ROOT}`], { detached: true, stdio: "ignore" });
  await new Promise((resolve, reject) => child.once("spawn", resolve).once("error", reject));
  child.unref();
}
