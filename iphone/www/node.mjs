// What library.mjs, cache.mjs and mpv.mjs use of Node. The files are kept by the app (App.swift): all
// of them are read when it opens, and each is sent back when it is written.
const files = await (await fetch("/data")).json(); // name -> text

export const existsSync = (name) => name in files;
export const readFileSync = (name) => files[name];
export const writeFileSync = (name, text) => { files[name] = text; };
// Files are written aside and then renamed, so this is when one is complete.
export function renameSync(from, to) {
  files[to] = files[from];
  delete files[from];
  tell("save", { name: to, text: files[to] });
}
export const homedir = () => "home";
export const join = (...parts) => parts.filter(Boolean).join("-");
