// Takes the place of ../../status.mjs, so that provider.mjs runs unchanged in the page: same functions,
// with the requests made by the app (App.swift).
export const via = (url, referer, agent) =>
  `/fetch?${new URLSearchParams({ u: url, ...(referer && { r: referer }), ...(agent && { a: agent }) })}`;
export const ask = (_, url, { headers }) => fetch(via(url, headers.Referer, headers["User-Agent"]));
export const failure = (_, err) => err;
