// The little of Node's Buffer that provider.mjs uses.
globalThis.Buffer = {
  from(text, encoding) {
    const bytes = encoding === "base64" ? Uint8Array.from(atob(text), (c) => c.charCodeAt(0)) : new TextEncoder().encode(text);
    bytes.toString = () => new TextDecoder().decode(bytes);
    return bytes;
  },
};
