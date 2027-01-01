// Writes dist/update.json, which tells installed copies about the version in dist/anichip-setup.exe, and
// the iPhone about the one in dist/anichip-iphone.json.
import { createHash, sign } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const at = (path) => new URL(`../${path}`, import.meta.url);
const { version } = JSON.parse(readFileSync(at("package.json"), "utf8"));
const hash = (file) => createHash("sha256").update(readFileSync(at(file))).digest("hex");
const signed = (text) => sign(null, Buffer.from(text), readFileSync(at(".data/update-key.pem"))).toString("base64");
const sha256 = hash("dist/anichip-setup.exe");
const web = { sha256: hash("dist/anichip-iphone.json"), shell: Number(readFileSync(at("iphone/Info.plist"), "utf8").match(/AnichipShell<\/key><integer>(\d+)/)[1]) };
web.signature = signed(`iphone ${version} ${web.shell} ${web.sha256}`);
writeFileSync(at("dist/update.json"), JSON.stringify({ version, sha256, signature: signed(`${version} ${sha256}`), web }));
