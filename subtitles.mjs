// Turns the provider's subtitle labels into one track per language, and picks the one to show.
// The labels vary by show: "Portuguese - Brazil", "Portuguese (- Portugues(Brasil))"...
const RARE = { BAQ: "Basque", CAT: "Catalan", GLG: "Galician", NOB: "Norwegian" };
// Languages with two versions. A label that names neither is the second, unless that is taken.
const VERSIONS = {
  Portuguese: [["Brazil", /bra[zs]il/i], ["Portugal", /portugal|european/i]],
  Spanish: [["Latin America", /latin|\blat\b/i], ["Spain", /spain|castilian|european|espana|\besp\b/i]],
  Chinese: [["Traditional", /traditional/i], ["Simplified", /simplified/i]],
};
const PARTIAL = /forced|signs/i; // only the signs on screen, not the dialogue
const OTHER = /\bdub|dubtitle|\bcc\b|sdh|honorific/i; // made for the dub or the hard of hearing

// [{ label, src, default }] to [{ lang, src }], the provider's own choice first.
export function byLanguage(tracks) {
  const full = tracks.filter((t) => !PARTIAL.test(t.label))
    .sort((a, b) => Boolean(b.default) - Boolean(a.default) || OTHER.test(a.label) - OTHER.test(b.label))
    .map(({ label, src }) => {
      const word = label.match(/^[^\s(-]+/)?.[0] ?? label;
      const name = RARE[word] ?? word;
      return { name, src, version: VERSIONS[name]?.find(([, re]) => re.test(label))?.[0] };
    });
  const found = new Map();
  for (const { name, src, version } of full) {
    let lang = name;
    if (VERSIONS[name]) {
      const [first, second] = VERSIONS[name].map(([v]) => v);
      const taken = full.some((t) => t.name === name && t.version === second);
      lang = `${name} (${version ?? (taken ? first : second)})`;
    }
    if (!found.has(lang)) found.set(lang, { lang, src });
  }
  return [...found.values()];
}

// The dialogue of an .ass file as WebVTT; anything else stays as it is. Drawings, karaoke and the text
// placed over signs are left out.
export function toVtt(text) {
  if (!/^\uFEFF?\[Script Info\]/i.test(text)) return text;
  const stamp = (time) => `0${time.trim()}0`; // 0:01:02.34
  const cues = text.split(/\r?\n/).filter((line) => line.startsWith("Dialogue:")).flatMap((line) => {
    const fields = line.split(",");
    const words = fields.slice(9).join(",");
    if (/\\(p[1-9]|pos|move|k)/i.test(words)) return [];
    const plain = words.replace(/\{[^}]*\}/g, "").replace(/\\N/gi, "\n").replace(/\\h/g, " ").trim();
    return plain ? [`${stamp(fields[1])} --> ${stamp(fields[2])}\n${/\\an[789]/.test(words) ? "{\\an8}" : ""}${plain}`] : [];
  });
  return `WEBVTT\n\n${cues.join("\n\n")}\n`;
}

// The files break a sentence in two short lines. It goes in one, and the player breaks it when it does not fit.
// What two people say, and lists like the lines of a sign, stay as they are.
export function joinLines(vtt) {
  const bare = (line) => line.replace(/<[^>]*>|\{[^}]*\}/g, "").trim();
  const goesOn = (before, after) => !/^[-–—]/.test(before) && !/^[-–—]/.test(after) && (/[.,!?…:;"'”’)\]–—-]$/.test(before)
    || /^(["'“‘(…]|\.\.|\p{Ll}|I\b)/u.test(after)
    || /(^|\s)\p{Ll}\S*$/u.test(before) || (before.match(/(^|\s)\p{Ll}/gu) ?? []).length > 1); // a name starts the next line
  return vtt.replace(/\r/g, "").replace(/(-->[^\n]*\n)([^\n]+(?:\n[^\n]+)+)/g, (_, time, text) => time + text.split("\n")
    .reduce((all, line) => `${all}${goesOn(bare(all.slice(all.lastIndexOf("\n") + 1)), bare(line)) ? " " : "\n"}${line}`));
}

// The wanted language, else its other version, else English, else whatever there is.
export function pick(subtitles, wanted = "English") {
  const base = (lang) => lang.split(" (")[0];
  return subtitles.find((s) => s.lang === wanted)
    ?? subtitles.find((s) => base(s.lang) === base(wanted))
    ?? subtitles.find((s) => s.lang === "English")
    ?? subtitles[0] ?? null;
}
