// Runs before everything else: what the page asks of the server on the PC is answered by api.mjs, and
// requests to other sites are made by the app (App.swift), because a page may not read their answers.

// The address, in the app, of something on another site.
const via = (url, { headers, method, body } = {}) =>
  `/fetch?${new URLSearchParams({ u: url, ...(headers && { h: JSON.stringify(headers) }), ...(method && { m: method }), ...(body && { b: body }) })}`;
const tell = (name, body) => window.webkit?.messageHandlers[name]?.postMessage(body);

const ownFetch = window.fetch.bind(window);
window.fetch = async (url, options = {}) => {
  const address = String(url);
  if (address.startsWith("/api/")) return (await import("/api.mjs")).default(new URL(address, location.href), options.method ?? "GET");
  if (!/^https?:/.test(address) || address.startsWith(`${location.origin}/`)) return ownFetch(url, options);
  // The check of the connection is the one Windows uses, which has no https. Apple has its own.
  const safe = address.startsWith("http:") ? "https://www.apple.com/library/test/success.html" : address;
  return ownFetch(via(safe, options), { signal: options.signal });
};

// The little of Node's Buffer that provider.mjs uses.
window.Buffer = {
  from(text, encoding) {
    const bytes = encoding === "base64" ? Uint8Array.from(atob(text), (c) => c.charCodeAt(0)) : new TextEncoder().encode(text);
    bytes.toString = () => new TextDecoder().decode(bytes);
    return bytes;
  },
};
