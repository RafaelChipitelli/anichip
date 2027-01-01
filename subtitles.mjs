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

// The wanted language, else its other version, else English, else whatever there is.
export function pick(subtitles, wanted = "English") {
  const base = (lang) => lang.split(" (")[0];
  return subtitles.find((s) => s.lang === wanted)
    ?? subtitles.find((s) => base(s.lang) === base(wanted))
    ?? subtitles.find((s) => s.lang === "English")
    ?? subtitles[0] ?? null;
}
