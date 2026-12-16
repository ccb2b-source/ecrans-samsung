const fs = require("fs");
const path = require("path");

// Mêmes topics (IT, IA, Automobile), mais tous liés au secteur automobile.
function googleNews(query) {
  return "https://news.google.com/rss/search?q=" + encodeURIComponent(query + " when:14d") + "&hl=fr&gl=MA&ceid=MA:fr";
}
const AUTO_KEYWORDS = /automobile|voiture|véhicule|vehicule|conduite autonome|véhicule autonome|voiture électrique|voiture electrique|constructeur|tesla|renault|peugeot|stellantis|hyundai|kia\b|toyota|volkswagen|bmw|mercedes|audi\b|ford\b|nissan|byd\b|dacia|android auto|apple carplay/i;
const SOURCES = [
  // IT appliquée à l'automobile : logiciel embarqué, données, cybersécurité véhicule, usine connectée.
  { category: "it", source: "Google News", url: googleNews("(logiciel OR informatique OR cybersécurité OR données OR usine connectée) automobile") },
  { category: "it", source: "Frandroid", url: "https://www.frandroid.com/feed", filter: AUTO_KEYWORDS },
  { category: "it", source: "Numerama", url: "https://www.numerama.com/feed/", filter: AUTO_KEYWORDS },
  // IA appliquée à l'automobile : conduite autonome, ADAS, IA embarquée, production.
  { category: "ia", source: "Google News", url: googleNews("intelligence artificielle automobile OR conduite autonome OR véhicule autonome") },
  { category: "ia", source: "ActuIA", url: "https://www.actuia.com/feed/", filter: AUTO_KEYWORDS },
  // Secteur automobile : industrie, constructeurs, électrique, Maroc.
  { category: "auto", source: "Auto Plus", url: "https://www.autoplus.fr/feed" },
  { category: "auto", source: "Caradisiac", url: "https://www.caradisiac.com/rss.xml" },
  { category: "auto", source: "Google News", url: googleNews("industrie automobile Maroc OR constructeur automobile OR voiture électrique") }
];

const NAMED_ENTITIES = {
  amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ",
  rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", hellip: "…",
  laquo: "«", raquo: "»", ndash: "–", mdash: "—", deg: "°",
  eacute: "é", egrave: "è", ecirc: "ê", euml: "ë", agrave: "à",
  acirc: "â", ccedil: "ç", icirc: "î", iuml: "ï", ocirc: "ô",
  ugrave: "ù", ucirc: "û", uuml: "ü", oelig: "œ", euro: "€"
};
function decodeEntities(text) {
  return text
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&([a-zA-Z]+);/g, (match, name) =>
      Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, name) ? NAMED_ENTITIES[name] : match);
}
function clean(value) {
  // Deux passages : certains flux double-encodent (&amp;#8217;).
  const stripped = String(value || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ");
  return decodeEntities(decodeEntities(stripped)).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}
function tag(block, name) {
  const match = block.match(new RegExp("<" + name + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + name + ">", "i"));
  return match ? clean(match[1]) : "";
}
function image(block) {
  const patterns = [
    /<media:content[^>]+url="([^"]+)"/i,
    /<media:thumbnail[^>]+url="([^"]+)"/i,
    /<enclosure[^>]+url="([^"]+)"[^>]+type="image/i,
    /<img[^>]+src="([^"]+)"/i
  ];
  for (const pattern of patterns) {
    const match = block.match(pattern);
    if (match) return match[1].replace(/&amp;/g, "&");
  }
  return "";
}

async function fetchSource(item) {
  const response = await fetch(item.url, {
    headers: { "user-agent": "Mozilla/5.0 (compatible; SignagePrototype/1.0)" },
    signal: AbortSignal.timeout(20000)
  });
  if (!response.ok) throw new Error(item.source + " HTTP " + response.status);
  const xml = await response.text();
  const blocks = xml.match(/<item[\s\S]*?<\/item>/gi) || xml.match(/<entry[\s\S]*?<\/entry>/gi) || [];
  return blocks.slice(0, 20).map((block) => ({
    category: item.category,
    source: item.source,
    title: tag(block, "title").replace(/\s+-\s+[^-]{2,40}$/, ""),
    summary: (tag(block, "description") || tag(block, "summary")).slice(0, 240),
    link: tag(block, "link"),
    image: image(block),
    publishedAt: tag(block, "pubDate") || tag(block, "published") || tag(block, "updated")
  })).filter((article) => article.title && (!item.filter || item.filter.test(article.title))).slice(0, 8);
}

(async () => {
  const settled = await Promise.allSettled(SOURCES.map(fetchSource));
  let articles = [];
  settled.forEach((result, index) => {
    if (result.status === "fulfilled") {
      console.log(SOURCES[index].source + ": " + result.value.length + " articles");
      articles = articles.concat(result.value);
    } else {
      console.warn(SOURCES[index].source + ": " + result.reason.message);
    }
  });

  // Rotation équilibrée IT / IA / Auto.
  const byCategory = { it: [], ia: [], auto: [] };
  articles.forEach((a) => byCategory[a.category].push(a));
  const balanced = [];
  let added = true;
  while (added) {
    added = false;
    for (const category of ["it", "ia", "auto"]) {
      if (byCategory[category].length) { balanced.push(byCategory[category].shift()); added = true; }
    }
  }

  if (!balanced.length) throw new Error("Aucun article récupéré, ancien fichier conservé.");
  const output = { generatedAt: new Date().toISOString(), articles: balanced.slice(0, 36) };
  const target = path.join(__dirname, "..", "data", "news.json");
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, JSON.stringify(output, null, 2) + "\n");
  console.log("Écrit " + output.articles.length + " articles dans data/news.json");
})().catch((error) => { console.error(error); process.exit(1); });
