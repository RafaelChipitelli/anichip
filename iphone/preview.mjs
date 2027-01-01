// The iPhone app on the PC, inside the drawing of an iPhone: node iphone/preview.mjs, then open the
// address it prints. It takes the place of App.swift, and the page loads again when a file changes.
// What is watched here is kept in .data/iphone, apart from everything else.
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, readdirSync, watch, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { extname, join } from "node:path";

const PORT = Number(process.env.PORT ?? 8798);
const HERE = import.meta.dirname;
const ROOT = join(HERE, "..");
const DATA = process.env.DATA ?? join(ROOT, ".data", "iphone");
mkdirSync(DATA, { recursive: true });
const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon" };
const SHARED = ["library.mjs", "cache.mjs", "mal.mjs", "miruro.mjs", "notes.mjs", "provider.mjs", "status.mjs", "subtitles.mjs", "sync.mjs", "videos.mjs", "subtitle-lines.json"]; // as in build.sh

function find(name) {
  if (name === "hls.min.js") return createRequire(import.meta.url).resolve("hls.js/dist/hls.min.js");
  return [join(HERE, "www", name), join(ROOT, "public", name), ...(SHARED.includes(name) ? [join(ROOT, name)] : [])].find(existsSync);
}
// The frame is as big as an iPhone 15 to 17, and a mouse counts as a finger.
const adapt = (name, text) => (name === "style.css" ? text.replaceAll("(hover: none)", "(min-width: 0)").replaceAll("(hover: hover)", "(max-width: 0)")
  : name === "phone.css" ? `${text}\n:root { --top: 59px; --bottom: 34px; }\n.playing { --bottom: 21px; --notch: 59px; }\n` : text);
const FAKE_APP = `<script src="/finger.js"></script><script>window.webkit = { messageHandlers: {
  mal: {},
  save: { postMessage: (body) => { const r = new XMLHttpRequest(); r.open("POST", "/save"); r.send(JSON.stringify(body)); } },
  player: { postMessage: (on) => parent.turn?.(on) },
  log: { postMessage: (text) => console.log(text) } } };</script>`;

let updated = null;
const open = new Set();
let soon;
for (const folder of [join(HERE, "www"), join(ROOT, "public"), ROOT]) {
  watch(folder, (_, name) => {
    if (!/\.(mjs|js|css|html)$/.test(name ?? "")) return;
    clearTimeout(soon);
    soon = setTimeout(() => { for (const res of open) res.write("data: changed\n\n"); }, 300);
  });
}

createServer({ maxHeaderSize: 8e6 }, async (req, res) => { // what is sent to other sites comes in the address
  const url = new URL(req.url, "http://localhost");
  const send = (status, type, body) => { res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" }); res.end(body); };
  try {
    // Keeps out websites that point their own name at this computer.
    if (![`127.0.0.1:${PORT}`, `localhost:${PORT}`].includes(req.headers.host)) return send(403, "text/plain", "");
    if (url.pathname === "/") return send(200, "text/html; charset=utf-8", readFileSync(join(HERE, "preview.html")));
    if (url.pathname === "/finger.js") return send(200, "text/javascript", readFileSync(join(HERE, "finger.js")));
    if (url.pathname === "/changes") {
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store" });
      open.add(res);
      return res.on("close", () => open.delete(res));
    }
    if (url.pathname === "/data") {
      return send(200, "application/json", JSON.stringify(Object.fromEntries(readdirSync(DATA).map((f) => [f, readFileSync(join(DATA, f), "utf8")]))));
    }
    if (url.pathname === "/save" && req.method === "POST" && req.headers.origin === `http://${req.headers.host}`) {
      let body = "";
      for await (const chunk of req) body += chunk;
      const { name, text } = JSON.parse(body);
      if (/^[\w-]+\.json$/.test(name)) writeFileSync(join(DATA, name), text);
      return send(200, "text/plain", "");
    }
    if (url.pathname === "/alerts") return send(200, "application/json", '{"allowed":true}');
    // UPDATE=9.9.9 shows the offer of a new version; "installing" it changes nothing.
    if (url.pathname === "/update") return send(200, "application/json", JSON.stringify({ current: updated ?? "0", ...(!updated && { version: process.env.UPDATE }) }));
    if (url.pathname === "/update/install") {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      updated = process.env.UPDATE;
      return send(200, "application/json", "{}");
    }
    if (url.pathname === "/fetch") {
      if (req.headers["sec-fetch-site"] !== "same-origin") return send(403, "text/plain", "");
      const ask = url.searchParams;
      const headers = JSON.parse(ask.get("h") ?? "{}");
      if (req.headers.range) headers.Range = req.headers.range;
      const up = await fetch(ask.get("u"), { headers, method: ask.get("m") ?? "GET", body: ask.get("b") ?? undefined });
      const out = { "Content-Type": up.headers.get("content-type") ?? "application/octet-stream", "X-Url": up.url };
      for (const h of ["retry-after", "content-range", "last-modified"]) if (up.headers.has(h)) out[h] = up.headers.get(h);
      res.writeHead(up.status, out);
      return res.end(Buffer.from(await up.arrayBuffer()));
    }
    const name = url.pathname.slice(1);
    const file = find(name);
    if (!file) return send(404, "text/plain", "Not found.");
    const type = TYPES[extname(file)] ?? "text/plain";
    if (!/text|json/.test(type)) return send(200, type, readFileSync(file));
    let text = adapt(name, readFileSync(file, "utf8"));
    if (name === "index.html") text = text.replace('<script src="/boot.js">', `${FAKE_APP}$&`);
    send(200, `${type}; charset=utf-8`, text);
  } catch (err) {
    if (!res.headersSent) send(502, "text/plain", err.message);
  }
}).listen(PORT, "127.0.0.1", () => console.log(`http://127.0.0.1:${PORT}`));
