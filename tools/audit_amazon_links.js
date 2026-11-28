#!/usr/bin/env node
/**
 * audit_amazon_links.js — Amazon affiliate link integrity audit (and optional fix).
 *
 * WHY: wrong or dead ASINs silently lose commission. Example found 2026-11-27:
 * "Fender Player II Stratocaster" buttons pointed at the Fender Telepath *wireless system*,
 * the live /go/yamaha-fg800 link opened the FG830, homepage/quiz linked dead (404) ASINs.
 *
 * WHAT IT DOES
 *   1. Finds every amazon.com/dp/ASIN link in the site's HTML (+ quiz/go.html JS objects).
 *   2. Labels each occurrence with the product the PAGE says it is (anchor text, nearest
 *      product heading, or the quiz object's `name`).
 *   3. Fetches the live Amazon product title for each unique ASIN (cached).
 *   4. Flags DEAD (404), UNAVAILABLE, and MISMATCH (label's model tokens not in Amazon title).
 *   5. --fix rewrites flagged links to a compliant Amazon *search* link for the label
 *      (always lands on the right product family; upgrade to a verified /dp/ later).
 *
 * USAGE
 *   node tools/audit_amazon_links.js            # audit only -> audit/amazon-links-report.md
 *   node tools/audit_amazon_links.js --fix      # audit + rewrite flagged links in place
 *   node tools/audit_amazon_links.js --refresh  # ignore title cache, refetch everything
 *
 * Cache: tools/.cache/amazon_titles.json (titles are re-fetched after 14 days).
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const TAG = 'reviewsguitar-20';
const args = new Set(process.argv.slice(2));
const FIX = args.has('--fix');
const REFRESH = args.has('--refresh');
const DELAY_MS = 1600;
const CACHE_PATH = path.join(__dirname, '.cache', 'amazon_titles.json');
const REPORT_MD = path.join(ROOT, 'audit', 'amazon-links-report.md');
const REPORT_JSON = path.join(ROOT, 'audit', 'amazon-links-report.json');
const SKIP_DIRS = new Set(['node_modules', '.git', 'GSC', 'docs', 'templates', 'audit', 'tools', 'youtube', '.vercel', '.kilo', '.claude']);

// ---------- helpers ----------
const sleep = ms => new Promise(r => setTimeout(r, ms));
const stripTags = s => s.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]*>/g, ' ');
const decode = s => s.replace(/&amp;/g, '&').replace(/&#39;|&#x27;|&apos;/gi, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ');
const norm = s => decode(String(s)).toLowerCase().replace(/[’'´`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const STOP = new Set(['guitar', 'guitars', 'acoustic', 'electric', 'the', 'and', 'with', 'series', 'set', 'of', 'for', 'a', 'an', 'folk', 'shop', 'check', 'price', 'on', 'amazon', 'view', 'buy', 'best', 'top', 'pick']);

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(path.join(dir, e.name), out); }
    else if (e.name.endsWith('.html')) out.push(path.join(dir, e.name));
  }
  return out;
}

function knownNames() {
  const names = new Set();
  const products = JSON.parse(fs.readFileSync(path.join(ROOT, 'products.json'), 'utf8'));
  for (const p of products) {
    names.add(p.name);
    // short form: drop trailing generic words ("Acoustic Guitar", "Dreadnought", "Pedal"...)
    const short = p.name.replace(/\s+(Acoustic(-Electric)? Guitar|Electric Guitar|Guitar|Dreadnought|Combo Amp|Set of 6)$/i, '');
    if (short.length >= 6) names.add(short);
  }
  const quiz = fs.existsSync(path.join(ROOT, 'quiz.html')) ? fs.readFileSync(path.join(ROOT, 'quiz.html'), 'utf8') : '';
  for (const m of quiz.matchAll(/name:\s*"([^"]{4,80})"/g)) names.add(m[1]);
  const gearPath = path.join(ROOT, 'youtube', 'gear.json');
  if (fs.existsSync(gearPath)) {
    const gear = JSON.parse(fs.readFileSync(gearPath, 'utf8'));
    for (const g of Object.values(gear.items || {})) names.add(g.name);
  }
  return [...names].sort((a, b) => b.length - a.length);
}

// nearest (right-most) known product name inside text
function nearestName(text, names) {
  const t = norm(text);
  let best = null, bestEnd = -1;
  for (const n of names) {
    const nn = norm(n);
    if (!nn) continue;
    const idx = t.lastIndexOf(nn);
    if (idx < 0) continue;
    const end = idx + nn.length;
    if (end > bestEnd || (end === bestEnd && nn.length > norm(best).length)) { best = n; bestEnd = end; }
  }
  return best;
}

// Product names a page declares about itself (JSON-LD Product nodes, card titles, table cells)
function pageNames(html) {
  const out = new Set();
  for (const m of html.matchAll(/"@type":\s*"Product",\s*"name":\s*"([^"]{4,100})"/g)) out.add(decode(m[1]));
  for (const m of html.matchAll(/class="(?:product-title|product-name-cell)"[^>]*>\s*(?:<strong>)?([^<]{4,100})</g)) out.add(decode(m[1]).trim());
  return [...out];
}

function labelFor(html, i, names, file) {
  // JSON-LD Product node:  "@type": "Product", "name": "X", ... "offers": { "url": ".../dp/ASIN" }
  const sOpen = html.lastIndexOf('<script', i), sClose = html.lastIndexOf('</script>', i);
  if (sOpen > sClose && /application\/ld\+json/.test(html.slice(sOpen, sOpen + 60))) {
    const pn = [...html.slice(sOpen, i).matchAll(/"@type":\s*"Product",\s*"name":\s*"([^"]+)"/g)].pop();
    if (pn) return { label: decode(pn[1]), confidence: 'high', how: 'json-ld' };
  }
  // JS object pattern (quiz.html):  name: "X", ... asin: "ASIN" / amazonUrl: ".../dp/ASIN"
  const back = html.slice(Math.max(0, i - 900), i);
  const js = [...back.matchAll(/name:\s*"([^"]+)"/g)].pop();
  if (js && /quiz\.html$/.test(file)) return { label: js[1], confidence: 'high', how: 'js-name' };
  // go.html catalog:  'slug': 'https://www.amazon.com/dp/ASIN?tag=' + AFFILIATE_TAG
  // (the match index sits at "amazon.com/dp/…", so the text before it ends with "https://www.")
  const goKey = back.match(/['"]([a-z0-9-]+)['"]:\s*['"]https:\/\/(?:www\.)?$/);
  if (goKey && /go\.html$/.test(file)) return { label: goKey[1].replace(/-/g, ' '), confidence: 'medium', how: 'go-slug' };
  // Inside an <a ...> tag?  Use the anchor text if it names a product.
  const aStart = html.lastIndexOf('<a', i);
  const aEnd = html.indexOf('>', i);
  if (aStart >= 0 && aEnd > 0 && html.lastIndexOf('>', i) < aStart) {
    const close = html.indexOf('</a>', aEnd);
    if (close > 0 && close - aEnd < 400) {
      const anchorText = decode(stripTags(html.slice(aEnd + 1, close)));
      const n = nearestName(anchorText, names);
      if (n) return { label: n, confidence: 'high', how: 'anchor-text' };
    }
  }
  // Nearest product name in the preceding text (card heading / table row)
  const windowText = decode(stripTags(html.slice(Math.max(0, i - 2500), i)));
  const n = nearestName(windowText, names);
  if (n) return { label: n, confidence: 'medium', how: 'nearest-heading' };
  return { label: null, confidence: 'none', how: 'none' };
}

function verdict(label, info) {
  if (!info) return 'UNKNOWN';
  if (info.status === 404) return 'DEAD';
  if (!info.title) return 'UNKNOWN';
  if (info.unavailable) return 'UNAVAILABLE';
  if (!label) return 'UNLABELED';
  const title = norm(info.title);
  const tTokens = title.split(' ');
  const lTokens = norm(label).split(' ').filter(t => t && !STOP.has(t));
  if (!lTokens.length) return 'UNLABELED';
  // digit-bearing model tokens may be embedded: "pac112v" contains "112v", "fg800j" contains "fg800"
  // …and may be split in the title: "gen3" vs "Gen 3", "p90" vs "P-90"
  const squashed = title.replace(/ /g, '');
  const has = tok => tTokens.some(tt => tt === tok || (/\d/.test(tok) && tt.includes(tok))) || (/\d/.test(tok) && squashed.includes(tok));
  const digitToks = lTokens.filter(t => /\d/.test(t));
  if (digitToks.some(t => !has(t))) return 'MISMATCH';
  const hit = lTokens.filter(has).length / lTokens.length;
  return hit >= 0.6 ? 'OK' : 'MISMATCH';
}

async function fetchTitle(asin) {
  const res = await fetch(`https://www.amazon.com/dp/${asin}`, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36',
      'Accept-Language': 'en-US,en;q=0.9',
      'Accept': 'text/html,application/xhtml+xml'
    },
    redirect: 'follow'
  });
  const html = await res.text();
  const t = (html.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1] || '';
  let title = decode(t).replace(/^Amazon\.com\s*:\s*/i, '').replace(/\s*:\s*[^:]*$/, '').trim();
  const blocked = /robot check|captcha|sorry! something went wrong/i.test(html) || /^amazon\.com$/i.test(decode(t).trim());
  if (blocked) title = '';
  const avail = (html.match(/id="availability"[\s\S]{0,700}/) || [''])[0];
  const unavailable = /currently unavailable/i.test(stripTags(avail));
  return { status: res.status, title, unavailable, blocked, checked: new Date().toISOString().slice(0, 10) };
}

function searchUrl(label) {
  return `https://www.amazon.com/s?k=${encodeURIComponent(label).replace(/%20/g, '+')}&tag=${TAG}`;
}

// ---------- main ----------
(async () => {
  const names = knownNames();
  const files = walk(ROOT);
  const occ = []; // {file, index, asin, label, confidence, how, kind}
  for (const f of files) {
    const html = fs.readFileSync(f, 'utf8');
    const localNames = [...new Set([...pageNames(html), ...names])].sort((a, b) => b.length - a.length);
    const re = /amazon\.com\/dp\/([A-Z0-9]{10})/g;
    let m;
    while ((m = re.exec(html))) {
      const L = labelFor(html, m.index, localNames, f);
      occ.push({ file: path.relative(ROOT, f).replace(/\\/g, '/'), index: m.index, asin: m[1], ...L });
    }
  }
  const asins = [...new Set(occ.map(o => o.asin))].sort();

  // titles (cached)
  let cache = {};
  try { cache = JSON.parse(fs.readFileSync(CACHE_PATH, 'utf8')); } catch (e) {}
  const stale = c => !c || !c.checked || (Date.now() - Date.parse(c.checked)) > 14 * 864e5 || (!c.title && c.status !== 404);
  const todo = asins.filter(a => REFRESH || stale(cache[a]));
  console.log(`Occurrences: ${occ.length} in ${new Set(occ.map(o => o.file)).size} files | unique ASINs: ${asins.length} | to fetch: ${todo.length}`);
  for (const [k, a] of todo.entries()) {
    try {
      let info = await fetchTitle(a);
      if (info.blocked) { await sleep(6000); info = await fetchTitle(a); }
      cache[a] = info;
      process.stdout.write(`  [${k + 1}/${todo.length}] ${a} ${info.status} ${info.blocked ? '(blocked)' : ''} ${info.title.slice(0, 70)}\n`);
    } catch (e) {
      console.log(`  ${a} fetch error: ${e.message}`);
    }
    fs.mkdirSync(path.dirname(CACHE_PATH), { recursive: true });
    fs.writeFileSync(CACHE_PATH, JSON.stringify(cache, null, 2));
    await sleep(DELAY_MS);
  }

  // verdicts
  for (const o of occ) o.verdict = verdict(o.label, cache[o.asin]);
  const flagged = occ.filter(o => ['DEAD', 'MISMATCH', 'UNAVAILABLE'].includes(o.verdict));

  // report
  const byAsin = {};
  for (const o of occ) {
    const b = byAsin[o.asin] = byAsin[o.asin] || { asin: o.asin, title: cache[o.asin]?.title || '', status: cache[o.asin]?.status, count: 0, labels: {}, files: new Set(), verdicts: {} };
    b.count++; b.files.add(o.file);
    const k = o.label || '(unlabeled)';
    b.labels[k] = (b.labels[k] || 0) + 1;
    b.verdicts[o.verdict] = (b.verdicts[o.verdict] || 0) + 1;
  }
  const rows = Object.values(byAsin).sort((a, b) => b.count - a.count);
  let md = `# Amazon link integrity report\n\nGenerated ${new Date().toISOString().slice(0, 16).replace('T', ' ')} by \`tools/audit_amazon_links.js\`.\n\n`;
  md += `- Occurrences: **${occ.length}** across **${new Set(occ.map(o => o.file)).size}** HTML files\n- Unique ASINs: **${asins.length}**\n- Flagged occurrences (dead / wrong product / unavailable): **${flagged.length}** in **${new Set(flagged.map(o => o.file)).size}** files\n\n`;
  md += `## Flagged ASINs\n\n| ASIN | Amazon says | Site says (label × count) | Verdicts | Files |\n|---|---|---|---|---|\n`;
  for (const r of rows.filter(r => Object.keys(r.verdicts).some(v => ['DEAD', 'MISMATCH', 'UNAVAILABLE'].includes(v)))) {
    md += `| ${r.asin} | ${r.status === 404 ? '**404 dead**' : (r.title || '?').slice(0, 70)} | ${Object.entries(r.labels).map(([l, c]) => `${l} ×${c}`).join('<br>')} | ${Object.entries(r.verdicts).map(([v, c]) => `${v} ${c}`).join(', ')} | ${r.files.size} |\n`;
  }
  md += `\n## All ASINs\n\n| ASIN | Amazon title | Uses | Labels |\n|---|---|---|---|\n`;
  for (const r of rows) md += `| ${r.asin} | ${r.status === 404 ? '404' : (r.title || '?').slice(0, 80)} | ${r.count} | ${Object.keys(r.labels).slice(0, 4).join('; ')} |\n`;
  fs.writeFileSync(REPORT_MD, md);
  fs.writeFileSync(REPORT_JSON, JSON.stringify({ generated: new Date().toISOString(), occurrences: occ, titles: cache }, null, 2));
  console.log(`\nFlagged: ${flagged.length} occurrences in ${new Set(flagged.map(o => o.file)).size} files. Report: audit/amazon-links-report.md`);
  // Fix plan: group flagged occurrences by (ASIN, label) so a human approves PAIRS, not guesses.
  const plan = {};
  for (const o of flagged) {
    const k = o.asin + '|' + (o.label || '');
    const p = plan[k] = plan[k] || { asin: o.asin, amazon: cache[o.asin]?.status === 404 ? 'DEAD (404)' : (cache[o.asin]?.title || '?'), label: o.label, verdict: o.verdict, count: 0, how: {}, files: new Set() };
    p.count++; p.how[o.how] = (p.how[o.how] || 0) + 1; p.files.add(o.file);
  }
  const planRows = Object.values(plan).sort((a, b) => b.count - a.count);
  console.log('\nFix plan (ASIN | Amazon title -> site label  x count  [label source]):');
  for (const p of planRows) console.log(`  ${p.asin} | ${p.amazon.slice(0, 48)} -> "${p.label}" x${p.count} [${Object.entries(p.how).map(([h, c]) => h + ':' + c).join(' ')}] (${p.files.size} files)`);
  fs.writeFileSync(path.join(ROOT, 'audit', 'amazon-link-fix-plan.json'), JSON.stringify(planRows.map(p => ({ ...p, files: [...p.files] })), null, 2));

  if (!FIX) return;

  // ---------- fix: rewrite ONLY approved (asin,label) pairs to a search link for the label ----------
  // tools/amazon_link_fixes.json: [{ "asin": "B0D7G4MWZ9", "label": "Fender Player II Stratocaster", "query": "optional search text" }]
  const approvedPath = path.join(__dirname, 'amazon_link_fixes.json');
  const approved = fs.existsSync(approvedPath) ? JSON.parse(fs.readFileSync(approvedPath, 'utf8')) : [];
  const approvedMap = new Map(approved.map(a => [a.asin + '|' + a.label, a]));
  const toFix = occ.filter(o => o.label && o.file !== 'go.html' && approvedMap.has(o.asin + '|' + o.label));
  const dpUrl = asin => `https://www.amazon.com/dp/${asin}?tag=${TAG}`;
  for (const o of toFix) {
    const a = approvedMap.get(o.asin + '|' + o.label);
    o.newUrl = a.toAsin ? dpUrl(a.toAsin) : searchUrl(a.query || o.label);
  }
  const perFile = {};
  for (const o of toFix) (perFile[o.file] = perFile[o.file] || []).push(o);
  let changed = 0;
  for (const [file, list] of Object.entries(perFile)) {
    const fp = path.join(ROOT, file);
    let html = fs.readFileSync(fp, 'utf8');
    // apply from the end so indexes stay valid
    for (const o of list.sort((a, b) => b.index - a.index)) {
      const start = html.lastIndexOf('https://www.amazon.com', o.index);
      if (start < 0 || o.index - start > 30) continue;
      // JS concatenation form:  "https://www.amazon.com/dp/ASIN" + affiliateTag
      const jsForm = html.slice(start).match(/^https:\/\/www\.amazon\.com\/dp\/[A-Z0-9]{10}"\s*\+\s*affiliateTag/);
      if (jsForm) {
        html = html.slice(0, start) + o.newUrl + '"' + html.slice(start + jsForm[0].length);
        changed++; continue;
      }
      const urlMatch = html.slice(start).match(/^https:\/\/www\.amazon\.com\/dp\/[A-Z0-9]{10}[^"'\s<>]*/);
      if (!urlMatch) continue;
      html = html.slice(0, start) + o.newUrl + html.slice(start + urlMatch[0].length);
      changed++;
    }
    fs.writeFileSync(fp, html);
  }
  // quiz.html also stores a raw `asin:` field next to amazonUrl — keep it consistent with the new link
  const quizPath = path.join(ROOT, 'quiz.html');
  if (perFile['quiz.html'] && fs.existsSync(quizPath)) {
    let q = fs.readFileSync(quizPath, 'utf8');
    q = q.replace(/asin:\s*"([A-Z0-9]{10})",([\s\S]{0,700}?)amazonUrl:\s*"https:\/\/www\.amazon\.com\/(dp\/([A-Z0-9]{10})|s\?k=)/g,
      (m, oldAsin, mid, kind, newAsin) => `asin: "${newAsin || ''}",${mid}amazonUrl: "https://www.amazon.com/${kind}`);
    fs.writeFileSync(quizPath, q);
  }
  console.log(`\n--fix: rewrote ${changed} links in ${Object.keys(perFile).length} files (approved pairs in tools/amazon_link_fixes.json, tag=${TAG}).`);
})();
