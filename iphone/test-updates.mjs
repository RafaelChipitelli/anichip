// Updates for the build test of iphone.yml, signed with a key made here, which it prints:
//   node iphone/test-updates.mjs <anichip-iphone.json> <folder>
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [pages, out] = process.argv.slice(2);
const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const files = JSON.parse(readFileSync(pages, "utf8"));
const broken = { ...files, "api.mjs": Buffer.from("throw new Error('broken on purpose');").toString("base64") };

function make(name, version, content, shell = 1, signedAs = version) {
  const text = JSON.stringify(content);
  const sha256 = createHash("sha256").update(text).digest("hex");
  const signature = sign(null, Buffer.from(`iphone ${signedAs} ${shell} ${sha256}`), privateKey).toString("base64");
  mkdirSync(join(out, name), { recursive: true });
  writeFileSync(join(out, name, "anichip-iphone.json"), text);
  writeFileSync(join(out, name, "update.json"), JSON.stringify({ version, web: { sha256, shell, signature } }));
}
make("good", "99.0.0", files);
make("unsigned", "99.1.0", files, 1, "99.0.9");
make("altered", "99.1.0", files);
writeFileSync(join(out, "altered", "anichip-iphone.json"), JSON.stringify(broken));
make("pc", "99.1.0", files, 1000);
make("broken", "99.2.0", broken);
console.log(publicKey.export({ type: "spki", format: "der" }).subarray(-32).toString("base64"));
