// Builds the monthly Top 10 pages from the shared Supabase ratings.
// Run: node scripts/build-top10.mjs            (GitHub runs it on the 1st of each month)
// Writes top10/index.html, top10/YYYY-MM.html, top10/current.json,
// top10/archive.json, sitemap.xml and robots.txt.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";

const cfgText = readFileSync("config.js", "utf8");
const pick = k => (cfgText.match(new RegExp(k + '\\s*:\\s*"([^"]*)"')) || [])[1] || "";
const URL_ = pick("SUPABASE_URL"), KEY = pick("SUPABASE_ANON_KEY");
const SITE = (pick("SITE_URL") || "https://brvliltoaster.github.io/PitStop/").replace(/\/?$/, "/");
const CITY = pick("CITY") || "Vancouver";

const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const now = new Date(process.env.TOP10_MONTH ? process.env.TOP10_MONTH + "-02" : Date.now());
const ym = now.toISOString().slice(0, 7);
const monthName = now.toLocaleString("en-CA", { month: "long", year: "numeric", timeZone: "UTC" });

const THEMES = [
  { key: "overall", title: `Top 10 washrooms in ${CITY}`, h: "The best places to go, full stop.", tags: [] },
  { key: "peaceful", title: `Top 10 most serene washrooms in ${CITY}`, h: "Peace, quiet, and somewhere to sit and think.", tags: ["peaceful"] },
  { key: "view", title: `Top 10 outhouses with a view near ${CITY}`, h: "Backcountry thrones worth the hike.", tags: ["view", "backcountry"] },
  { key: "design", title: `Top 10 coolest washrooms by design in ${CITY}`, h: "Funky, modern and fancier than your living room.", tags: ["design"] }
];
const theme = THEMES[(now.getUTCFullYear() * 12 + now.getUTCMonth()) % THEMES.length];
const TAGNAME = { peaceful: "Peaceful", view_tags: "Great view", design: "Cool design", backcountry: "Backcountry" };

async function get(path) {
  const r = await fetch(`${URL_}/rest/v1/${path}`, { headers: { apikey: KEY, Authorization: `Bearer ${KEY}` } });
  if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`);
  return r.json();
}

let top = [], tips = {};
if (URL_ && KEY) {
  const rows = await get("spot_board?select=*&n=gt.0&limit=5000");
  const avg = r => (+r.clean + +r.privacy + +r.vibes) / 3;
  const bayes = r => (r.n * avg(r) + 3 * 3.5) / (r.n + 3); // a single 5-star review can't top the list
  const cols = theme.tags.map(t => (t === "view" ? "view_tags" : t));
  const tc = r => cols.reduce((a, c) => a + (r[c] || 0), 0);
  top = rows.filter(r => !cols.length || tc(r) > 0)
    .sort((a, b) => (cols.length ? tc(b) - tc(a) : 0) || bayes(b) - bayes(a))
    .slice(0, 10);
  if (top.length) {
    const ids = top.map(r => `"${r.id.replace(/"/g, "")}"`).join(",");
    for (const t of await get(`ratings?select=spot_id,comment&comment=not.is.null&spot_id=in.(${encodeURIComponent(ids)})&order=created_at.desc&limit=200`))
      tips[t.spot_id] ??= t.comment;
  }
} else {
  console.log("No Supabase keys in config.js: writing an empty Top 10 page.");
}

mkdirSync("top10", { recursive: true });
const archive = existsSync("top10/archive.json") ? JSON.parse(readFileSync("top10/archive.json", "utf8")) : [];
const entry = { month: ym, label: monthName, title: theme.title, count: top.length };
const arch = [entry, ...archive.filter(a => a.month !== ym)].sort((a, b) => b.month.localeCompare(a.month));

const items = top.map((r, i) => {
  const score = ((+r.clean + +r.privacy + +r.vibes) / 3).toFixed(1);
  const tags = Object.entries(TAGNAME).filter(([c]) => r[c]).map(([, l]) => l);
  return `<li><span class="rk">${i + 1}</span><div><h2>${esc(r.name)}</h2>
  <p class="meta">${score} out of 5 · ${r.n} rating${r.n === 1 ? "" : "s"}${tags.length ? " · " + esc(tags.join(", ")) : ""}</p>
  ${r.featured ? `<p>${esc(r.featured)}</p>` : ""}${tips[r.id] ? `<blockquote>${esc(tips[r.id])}</blockquote>` : ""}
  <a href="../#s-${encodeURIComponent(r.id)}">Open in Pit Stop →</a></div></li>`;
}).join("\n");

const ld = { "@context": "https://schema.org", "@type": "ItemList", name: `${theme.title} — ${monthName}`,
  itemListElement: top.map((r, i) => ({ "@type": "ListItem", position: i + 1, name: r.name, url: `${SITE}#s-${encodeURIComponent(r.id)}` })) };

const page = (self) => `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(theme.title)} — ${esc(monthName)} | Pit Stop</title>
<meta name="description" content="${esc(theme.h)} Rated by landscapers, tradespeople and everyone who works outside. Updated monthly.">
<link rel="canonical" href="${SITE}top10/${self}">
<meta property="og:title" content="${esc(theme.title)} — ${esc(monthName)}">
<meta property="og:description" content="${esc(theme.h)} Rated by people who work outside.">
<meta property="og:type" content="article"><meta property="og:url" content="${SITE}top10/${self}">
<link rel="icon" href="../icon.svg" type="image/svg+xml">
<link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700&family=Barlow:wght@400;600&display=swap" rel="stylesheet">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>
<style>
:root{color-scheme:light dark;--g:#1f3d2b;--o:#ff6b00;--bg:light-dark(#fff,#141a16);--ink:light-dark(#16201a,#eef2ee);--mut:light-dark(#5d6a61,#9faba3);--line:light-dark(#dfe4dd,#2e3830)}
*{box-sizing:border-box;min-width:0}body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.55 Barlow,system-ui,sans-serif}
header{background:var(--g);color:#fff;padding:28px max(5vw,16px) 32px}
.brand{font:700 22px/1 "Barlow Condensed",sans-serif;color:#fff;text-decoration:none}.brand b{color:var(--o)}
h1{font:700 clamp(34px,7vw,52px)/1.05 "Barlow Condensed",sans-serif;margin:18px 0 8px;text-wrap:balance;max-width:16ch}
.sub{margin:0;opacity:.9;max-width:60ch}.when{display:inline-block;margin-top:14px;background:var(--o);border-radius:99px;padding:4px 12px;font-weight:600;font-size:15px}
main{max-width:760px;margin:0 auto;padding:8px max(5vw,16px) 40px}
ol{list-style:none;margin:0;padding:0}li{display:flex;gap:16px;padding:20px 0;border-bottom:1px solid var(--line)}
.rk{flex:none;width:48px;height:48px;border-radius:12px;background:var(--o);color:#fff;display:grid;place-items:center;font:700 28px/1 "Barlow Condensed",sans-serif}
h2{font:700 26px/1.1 "Barlow Condensed",sans-serif;margin:2px 0 4px}.meta{color:var(--mut);margin:0 0 6px;font-size:15px}
blockquote{margin:6px 0;padding-left:12px;border-left:3px solid var(--o);font-style:italic}
a{color:light-dark(#b84a00,#ff9a52);font-weight:600}.empty{padding:28px 0;color:var(--mut)}
.arch{margin-top:28px}.arch a{display:block;padding:6px 0}footer{color:var(--mut);font-size:14px;margin-top:28px}
</style></head><body>
<header><a class="brand" href="../">PIT <b>STOP</b></a>
<h1>${esc(theme.title)}</h1><p class="sub">${esc(theme.h)} Ranked by the people who know best: crews who work outside all day.</p>
<span class="when">${esc(monthName)}</span></header>
<main>
${top.length ? `<ol>${items}</ol>` : `<p class="empty">Not enough ratings yet to crown a Top 10. Rate your favourite spots in the app and check back next month.</p>`}
<p style="margin-top:22px"><a href="../">Open the Pit Stop map →</a></p>
${arch.length > 1 ? `<section class="arch"><h2>Past lists</h2>${arch.filter(a => a.month !== ym).map(a => `<a href="${a.month}.html">${esc(a.title)} — ${esc(a.label)}</a>`).join("")}</section>` : ""}
<footer>Rankings use average cleanliness, privacy and vibes, weighted so a single review can't top the list. Updated on the 1st of every month.</footer>
</main></body></html>`;

writeFileSync("top10/index.html", page(""));
writeFileSync(`top10/${ym}.html`, page(`${ym}.html`));
writeFileSync("top10/archive.json", JSON.stringify(arch, null, 1));
writeFileSync("top10/current.json", JSON.stringify({ month: ym, label: monthName, theme: theme.key, title: theme.title, ids: top.map(r => r.id) }));
writeFileSync("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
<url><loc>${SITE}</loc></url>
<url><loc>${SITE}top10/</loc><lastmod>${ym}-01</lastmod></url>
${arch.map(a => `<url><loc>${SITE}top10/${a.month}.html</loc></url>`).join("\n")}
</urlset>
`);
writeFileSync("robots.txt", `User-agent: *\nAllow: /\nSitemap: ${SITE}sitemap.xml\n`);
console.log(`Top 10 for ${monthName}: ${theme.title} (${top.length} spots)`);
