// Updates for installed copies. installer/publish.ps1 puts each version in the releases of the
// repository, together with update.json, signed by a key that only exists on the computer that publishes.
import { spawn } from "node:child_process";
import { createHash, createPublicKey, verify } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { stop } from "./mpv.mjs";
import { DATA, ROOT, installed } from "./paths.mjs";
import { ask } from "./status.mjs";

const FILES = "https://github.com/RafaelChipitelli/anichip/releases/latest/download";
const KEY = createPublicKey({ key: Buffer.from("MCowBQYDK2VwAyEA6fRASEcz4Uy07losBx/xRxx1CPLgArhyk9dfRGx6x48=", "base64"), format: "der", type: "spki" });
const FOLDER = join(DATA, "update");
const current = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).version;

async function latest() {
  const res = await ask("github", `${FILES}/update.json`, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`Could not check for updates (${res.status}).`);
  const { version, sha256, signature } = await res.json();
  if (!verify(null, Buffer.from(`${version} ${sha256}`), KEY, Buffer.from(signature, "base64"))) {
    throw new Error("The update is not signed by anichip.");
  }
  return { version, sha256, isNew: version.localeCompare(current, "en", { numeric: true }) > 0 };
}

let percent = null; // of the download, while there is one

// A checkout is updated with git, so it never hears about new versions.
export async function check() {
  if (!installed) return { current, version: null };
  if (percent !== null) return { current, percent };
  // The page waits for `current` to change after an update, so it gets it even with no internet.
  const { version, isNew } = await latest().catch((err) => {
    console.error(err.message);
    return {};
  });
  if (isNew === false) await rm(FOLDER, { recursive: true, force: true }).catch(() => {}); // the last installer
  return { current, version: isNew ? version : null };
}

// Starts the installer, which ends this server, replaces the files and starts the new one.
export async function update() {
  if (!installed || percent !== null) return;
  percent = 0;
  try {
    const { sha256, isNew } = await latest();
    if (!isNew) return;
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
    if (createHash("sha256").update(file).digest("hex") !== sha256) throw new Error("The update did not download correctly.");
    mkdirSync(FOLDER, { recursive: true });
    const setup = join(FOLDER, "anichip-setup.exe");
    writeFileSync(setup, file);
    await stop();
    const child = spawn(setup, ["/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/update=yes", `/DIR=${ROOT}`], { detached: true, stdio: "ignore" });
    await new Promise((resolve, reject) => child.once("spawn", resolve).once("error", reject));
    child.unref();
  } finally {
    percent = null;
  }
}
