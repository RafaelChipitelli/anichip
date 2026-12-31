// Writes dist/update.json, which tells installed copies about the version in dist/anichip-setup.exe.
import { createHash, sign } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const at = (path) => new URL(`../${path}`, import.meta.url);
const { version } = JSON.parse(readFileSync(at("package.json"), "utf8"));
const sha256 = createHash("sha256").update(readFileSync(at("dist/anichip-setup.exe"))).digest("hex");
const signature = sign(null, Buffer.from(`${version} ${sha256}`), readFileSync(at(".data/update-key.pem"))).toString("base64");
writeFileSync(at("dist/update.json"), JSON.stringify({ version, sha256, signature }));
