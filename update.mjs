// Updates for installed copies. installer/publish.ps1 puts each version in the releases of the
// repository, together with update.json, signed by a key that only exists on the computer that publishes.
import { mkdirSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { stop } from "./mpv.mjs";
import { installed } from "./paths.mjs";
import { FOLDER, READY, SETUP, current, install, isWhole, readyVersion, signed, triedVersion } from "./ready.mjs";
import { ask } from "./status.mjs";

const FILES = "https://github.com/RafaelChipitelli/anichip/releases/latest/download";

async function latest() {
  const res = await ask("github", `${FILES}/update.json`, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`Could not check for updates (${res.status}).`);
  const text = await res.text();
  return { text, ...signed(JSON.parse(text)) };
}

let percent = null; // of the download, while there is one
let getting = null; // the download itself, one for everybody who asks
let wanted = true; // false once updating by itself was turned off

// A checkout is updated with git, so it never hears about new versions.
export async function check() {
  if (!installed) return { current, version: null };
  if (percent !== null) return { current, percent };
  // The page waits for `current` to change after an update, so it gets it even with no internet.
  const { version, isNew } = await latest().catch((err) => {
    console.error(err.message);
    return {};
  });
  if (isNew === false) await forget(); // the last installer
  return { current, version: isNew ? version : null, tried: Boolean(isNew) && triedVersion() === version };
}

// Gets the installer of the newest version, if it is not here yet. True when there is one.
async function download() {
  const { text, version, sha256, isNew } = await latest();
  if (!isNew) return false;
  if (readyVersion() === version) return true;
  percent = 0;
  await rm(READY, { force: true });
  const res = await fetch(`${FILES}/anichip-setup.exe`);
  if (!res.ok) throw new Error(`Could not download the update (${res.status}).`);
  const size = Number(res.headers.get("content-length"));
  const chunks = [];
  let got = 0;
  for await (const chunk of res.body) {
    chunks.push(chunk);
    got += chunk.length;
    if (size) percent = Math.floor((got / size) * 100);
  }
  const file = Buffer.concat(chunks);
  if (!isWhole(file, sha256)) throw new Error("The update did not download correctly.");
  mkdirSync(FOLDER, { recursive: true });
  writeFileSync(SETUP, file);
  writeFileSync(READY, text);
  return true;
}
const get = () => (getting ??= download().finally(() => { percent = getting = null; }));

// For the next time the app opens (open.mjs).
export async function prepare() {
  if (!installed) return;
  wanted = true;
  await get();
  if (!wanted) await forget();
}
export async function forget() {
  wanted = false;
  await rm(FOLDER, { recursive: true, force: true }).catch(() => {});
}
// Now.
export async function update() {
  if (!installed || !(await get())) return;
  await stop();
  await install("/VERYSILENT");
}
