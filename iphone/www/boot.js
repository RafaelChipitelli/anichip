// Runs before everything else: what the page asks of the server on the PC is answered by api.mjs, and
// requests to other sites are made by the app (App.swift), because a page may not read their answers.

// The address, in the app, of something on another site.
const via = (url, { headers, method, body } = {}) =>
  `/fetch?${new URLSearchParams({ u: url, ...(headers && { h: JSON.stringify(headers) }), ...(method && { m: method }), ...(body && { b: body }) })}`
    .replaceAll("+", "%20"); // the app does not read a plus as a space
const tell = (name, body) => window.webkit?.messageHandlers[name]?.postMessage(body);

const ownFetch = window.fetch.bind(window);
// The files the modules start from are read before them: Safari does not wait well for a module that
// waits for something itself when several ask for it.
const files = {}; // name -> text
let subtitleLines = {};
const engine = (async () => {
  const [saved, lines] = await Promise.all(["/data", "/subtitle-lines.json"].map(async (name) => (await ownFetch(name)).json()));
  Object.assign(files, saved);
  subtitleLines = lines;
  return import("/api.mjs");
})();
window.fetch = async (url, options = {}) => {
  const address = String(url);
  if (address.startsWith("/api/")) return (await engine).default(new URL(address, location.href), options.method ?? "GET", options.body);
  if (!/^https?:/.test(address) || address.startsWith(`${location.origin}/`)) return ownFetch(url, options);
  // The check of the connection is the one Windows uses, which has no https. Apple has its own.
  const safe = address.startsWith("http:") ? "https://www.apple.com/library/test/success.html" : address;
  const res = await ownFetch(via(safe, options), { signal: options.signal });
  const end = res.headers.get("x-url"); // provider.mjs looks at whether the site has moved
  return end ? Object.defineProperties(res, { url: { value: end }, redirected: { value: end !== safe } }) : res;
};

// The little of Node's Buffer that provider.mjs uses.
window.Buffer = {
  from(text, encoding) {
    const bytes = encoding === "base64" ? Uint8Array.from(atob(text), (c) => c.charCodeAt(0)) : new TextEncoder().encode(text);
    bytes.toString = () => new TextDecoder().decode(bytes);
    return bytes;
  },
};
