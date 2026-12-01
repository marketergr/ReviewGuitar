// build_internal_links.js — idempotent internal-linking pass.
//  1. Repairs "$1" price corruption ("\n    </main>99.99" -> "$199.99").
//  2. Adds a "Related comparisons" block to every /collections/*/*-vs-*.html page.
//  3. Adds a "More guides" block to every /best/ and /vs/ BOFU page.
//  4. Generates hub pages: pages/hub_best.html (/best) and pages/hub_vs.html (/vs).
//  5. Adds the two hubs to the sitewide footer "Guides" column.
// Run: node build_internal_links.js   (safe to re-run)
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const SITE = 'https://reviewsguitar.com';
const START = '<!-- rg-related:start -->';
const END = '<!-- rg-related:end -->';
const SILO_NAMES = { accessories: 'Accessories', acoustic: 'Acoustic Guitars', bass: 'Bass Guitars', buying: 'Buying Guides', electric: 'Electric Guitars', learning: 'Learning' };

const read = (p) => fs.readFileSync(p, 'utf8');
const esc = (s) => s.replace(/&(?!amp;|lt;|gt;|quot;|#)/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const stripBlock = (html) => html.replace(new RegExp(`\\s*${START}[\\s\\S]*?${END}`, 'g'), '');
const titleOf = (html) => ((html.match(/<title>([^<]*)<\/title>/) || [])[1] || '').trim();
const h1Of = (html) => ((html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1] || '').replace(/<[^>]+>/g, '').trim();
const cleanTitle = (t) => t.split(/\s+\|\s*/)[0].replace(/\s*\(\d{4}[^)]*\)\s*$/, '').replace(/\s*:\s*$/, '').trim();

const linkList = (links) => links.map((l) => `        <li><a href="${l.href}">${esc(l.text)}</a></li>`).join('\n');
const STYLE = `<style>.rg-related{max-width:1200px;margin:3rem auto;padding:2rem;border:1px solid #333;border-radius:12px;background:#111}.rg-related h2{font-family:'Montserrat',sans-serif;font-size:1.5rem;margin:0 0 1rem;color:#fff}.rg-related ul{list-style:none;padding:0;margin:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(260px,100%),1fr));gap:.6rem 1.5rem}.rg-related a{color:#ffb700;text-decoration:none}.rg-related a:hover{text-decoration:underline}.rg-related .rg-hubs{margin-top:1.25rem;color:#aaa}</style>`;
const block = (heading, links, hubs) => `${START}
    <section class="rg-related" aria-label="${esc(heading)}">
      ${STYLE}
      <h2>${esc(heading)}</h2>
      <ul>
${linkList(links)}
      </ul>
      <p class="rg-hubs">${hubs.map((h) => `<a href="${h.href}">${esc(h.text)}</a>`).join(' &middot; ')}</p>
    </section>
    ${END}`;

let stats = { priceFixFiles: 0, priceFixes: 0, comparisons: 0, bofu: 0, footers: 0 };

// ---------- 1. price corruption repair (all html) ----------
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.git', '.vercel'].includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.html')) out.push(p);
  }
  return out;
}
const allHtml = walk(ROOT);
for (const f of allHtml) {
  const html = read(f);
  let n = 0;
  const fixed = html.replace(/\r?\n[ \t]*<\/main>(?=\d)/g, () => { n++; return '$1'; });
  if (n) { fs.writeFileSync(f, fixed); stats.priceFixFiles++; stats.priceFixes += n; }
}

// ---------- 2. collection comparison pages ----------
const comps = []; // {silo, file, slug, a, b, title, href}
for (const silo of fs.readdirSync(path.join(ROOT, 'collections'))) {
  const dir = path.join(ROOT, 'collections', silo);
  if (!fs.statSync(dir).isDirectory()) continue;
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith('.html') || !name.includes('-vs-')) continue;
    const slug = name.slice(0, -5);
    const parts = slug.split('-vs-');
    const file = path.join(dir, name);
    comps.push({ silo, file, slug, a: parts[0], b: parts.slice(1).join('-vs-'), title: cleanTitle(titleOf(read(file))) || slug, href: `/collections/${silo}/${slug}` });
  }
}
const hubLinks = (silo) => [
  { href: '/vs', text: 'All guitar comparisons' },
  { href: '/best', text: 'Best-of buying guides' },
  ...(SILO_NAMES[silo] ? [{ href: `/collections/${silo}`, text: `${SILO_NAMES[silo]} hub` }] : []),
];
for (const c of comps) {
  const shares = (o) => o !== c && (o.a === c.a || o.b === c.a || o.a === c.b || o.b === c.b);
  const sameSilo = comps.filter((o) => o.silo === c.silo && o !== c);
  // product-sharing first, then neighbours in the silo (rotated by position so links spread evenly)
  const related = sameSilo.filter(shares);
  const idx = sameSilo.findIndex((o) => o.slug > c.slug);
  const rotated = idx < 0 ? sameSilo : sameSilo.slice(idx).concat(sameSilo.slice(0, idx));
  for (const o of rotated) if (related.length < 8 && !related.includes(o)) related.push(o);
  const picks = related.slice(0, 8).map((o) => ({ href: o.href, text: o.title }));
  if (!picks.length) continue;
  let html = stripBlock(read(c.file));
  const at = html.lastIndexOf('</main>');
  if (at < 0) continue;
  html = html.slice(0, at) + block('Related comparisons', picks, hubLinks(c.silo)) + '\n    ' + html.slice(at);
  fs.writeFileSync(c.file, html);
  stats.comparisons++;
}

// ---------- 3. BOFU /best/ and /vs/ pages ----------
const vercel = JSON.parse(read(path.join(ROOT, 'vercel.json')));
const bofu = { best: [], vs: [] };
for (const r of vercel.rewrites || []) {
  const m = r.source.match(/^\/(best|vs)\/([^/]+)$/);
  if (!m) continue;
  const file = path.join(ROOT, r.destination.replace(/^\//, '') + (r.destination.endsWith('.html') ? '' : '.html'));
  if (!fs.existsSync(file)) { console.warn('missing', r.destination); continue; }
  const html = read(file);
  bofu[m[1]].push({ kind: m[1], file, href: r.source, text: h1Of(html) || cleanTitle(titleOf(html)) || m[2] });
}
for (const kind of ['best', 'vs']) bofu[kind].sort((x, y) => x.text.localeCompare(y.text));
for (const kind of ['best', 'vs']) {
  const list = bofu[kind];
  list.forEach((p, i) => {
    const sib = [];
    for (let k = 1; sib.length < 8 && k < list.length; k++) sib.push(list[(i + k) % list.length]);
    const heading = kind === 'best' ? 'More best-of buying guides' : 'More head-to-head comparisons';
    const hubs = [{ href: '/best', text: 'All best-of guides' }, { href: '/vs', text: 'All comparisons' }, { href: '/', text: 'ReviewsGuitar home' }];
    let html = stripBlock(read(p.file));
    const at = html.lastIndexOf('</main>');
    if (at < 0) return;
    const insertAt = at + '</main>'.length; // BOFU <main> is a flex row; put the block after it
    html = html.slice(0, insertAt) + '\n    ' + block(heading, sib.map((s) => ({ href: s.href, text: s.text })), hubs) + html.slice(insertAt);
    fs.writeFileSync(p.file, html);
    stats.bofu++;
  });
}

// ---------- 4. hub pages ----------
const tpl = read(comps.find((c) => c.slug === 'fender-cd-60s-dreadnought-vs-martin-d-10e-road-series').file);
const bodyStart = tpl.slice(tpl.indexOf('<body'), tpl.indexOf('<main'));
const bodyEnd = tpl.slice(tpl.lastIndexOf('</main>'));
const gtag = (tpl.match(/<!-- Google tag[\s\S]*?<\/script>\s*<script>[\s\S]*?<\/script>/) || [''])[0];
function hubPage({ slug, title, h1, desc, intro, sections }) {
  const url = `${SITE}/${slug}`;
  const items = sections.flatMap((s) => s.links);
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'CollectionPage', name: h1, description: desc, url },
      { '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE}/` },
        { '@type': 'ListItem', position: 2, name: h1, item: url } ] },
      { '@type': 'ItemList', numberOfItems: items.length, itemListElement: items.map((l, i) => ({ '@type': 'ListItem', position: i + 1, url: SITE + l.href, name: l.text })) },
    ],
  };
  const secHtml = sections.map((s) => `
        <section class="rg-hub-section">
            <h2>${esc(s.heading)}</h2>
            <ul class="rg-hub-list">
${s.links.map((l) => `                <li><a href="${l.href}">${esc(l.text)}</a></li>`).join('\n')}
            </ul>
        </section>`).join('\n');
  return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(desc)}">
    <link rel="canonical" href="${url}">
    <meta property="og:type" content="website">
    <meta property="og:title" content="${esc(title)}">
    <meta property="og:description" content="${esc(desc)}">
    <meta property="og:url" content="${url}">
    <meta property="og:site_name" content="ReviewsGuitar.com">
    <link rel="icon" href="/favicon.png">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;700;800&family=Inter:wght@400;600&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="/css/style.min.css">
    <style>
        .rg-hub h1{font-family:'Montserrat',sans-serif;font-size:2.4rem;margin:2rem 0 1rem;color:#fff}
        .rg-hub .rg-intro{color:#bbb;max-width:760px;line-height:1.7;margin-bottom:2rem}
        .rg-hub-section{margin:2.5rem 0}
        .rg-hub-section h2{font-family:'Montserrat',sans-serif;font-size:1.5rem;color:#ffb700;border-bottom:1px solid #333;padding-bottom:.5rem;margin-bottom:1rem}
        .rg-hub-list{list-style:none;padding:0;margin:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(300px,100%),1fr));gap:.6rem 1.5rem}
        .rg-hub-list a{color:#f5f5f5;text-decoration:none}
        .rg-hub-list a:hover{color:#ffb700;text-decoration:underline}
    </style>
    <script type="application/ld+json">
${JSON.stringify(ld, null, 2)}
    </script>
    ${gtag}
</head>
${bodyStart}<main class="container rg-hub">
        <h1>${esc(h1)}</h1>
        <p class="rg-intro">${esc(intro)}</p>
${secHtml}
    ${bodyEnd}`;
}
const bestHub = hubPage({
  slug: 'best',
  title: 'Best Guitars & Gear 2026: All Buying Guides | ReviewsGuitar',
  h1: 'Best Guitars & Gear: All Buying Guides',
  desc: `Every ReviewsGuitar best-of buying guide in one place: ${bofu.best.length} guides covering acoustic, electric and bass guitars, amps and accessories for every budget.`,
  intro: 'Every best-of buying guide we have published, in one place. Pick a guide to see our top picks, prices and who each guitar or piece of gear suits best.',
  sections: [{ heading: 'Best-of buying guides', links: bofu.best }],
});
const silosWithComps = [...new Set(comps.map((c) => c.silo))].sort();
const vsHub = hubPage({
  slug: 'vs',
  title: 'Guitar Comparisons 2026: Every Head-to-Head | ReviewsGuitar',
  h1: 'Guitar Comparisons: Every Head-to-Head',
  desc: `All ${bofu.vs.length + comps.length} ReviewsGuitar head-to-head comparisons: acoustic, electric and bass guitars, amps and accessories compared on tone, build, price and value.`,
  intro: 'Torn between two models? Every side-by-side comparison on ReviewsGuitar is listed below, grouped by category, so you can find the matchup you are weighing.',
  sections: [
    { heading: 'Featured head-to-heads', links: bofu.vs },
    ...silosWithComps.map((s) => ({
      heading: `${SILO_NAMES[s] || s} comparisons`,
      links: comps.filter((c) => c.silo === s).sort((x, y) => x.title.localeCompare(y.title)).map((c) => ({ href: c.href, text: c.title })),
    })),
  ],
});
fs.writeFileSync(path.join(ROOT, 'pages', 'hub_best.html'), bestHub);
fs.writeFileSync(path.join(ROOT, 'pages', 'hub_vs.html'), vsHub);

// vercel rewrites for the hubs (prepend so they win over nothing else; idempotent)
const want = [
  { source: '/best', destination: '/pages/hub_best' },
  { source: '/vs', destination: '/pages/hub_vs' },
];
let vChanged = false;
for (const w of want) if (!vercel.rewrites.some((r) => r.source === w.source)) { vercel.rewrites.unshift(w); vChanged = true; }
if (vChanged) fs.writeFileSync(path.join(ROOT, 'vercel.json'), JSON.stringify(vercel, null, 2) + '\n');

// ---------- 5. sitewide footer links ----------
const anchor = '<li><a href="/collections/buying">Buying Strategy</a></li>';
for (const f of walk(ROOT)) {
  let html = read(f);
  if (!html.includes(anchor) || html.includes('<li><a href="/vs">All Comparisons</a></li>')) continue;
  html = html.split(anchor).join(`${anchor}\n                    <li><a href="/best">Best-of Guides</a></li>\n                    <li><a href="/vs">All Comparisons</a></li>`);
  fs.writeFileSync(f, html);
  stats.footers++;
}

console.log(JSON.stringify({ ...stats, bestHubLinks: bofu.best.length, vsHubLinks: bofu.vs.length + comps.length }, null, 1));
