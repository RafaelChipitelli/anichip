// Puts the pages of a built app in one file, which App.swift gets as an update:
//   node iphone/pack.mjs <anichip.app>/www <file>
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [folder, out] = process.argv.slice(2);
const files = {};
for (const name of readdirSync(folder, { recursive: true })) {
  if (statSync(join(folder, name)).isFile()) files[name.replaceAll("\\", "/")] = readFileSync(join(folder, name), "base64");
}
writeFileSync(out, JSON.stringify(files));
