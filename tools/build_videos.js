#!/usr/bin/env node
/**
 * build_videos.js — YouTube -> reviewsguitar.com -> Amazon build.
 *
 * Reads:  youtube/config.json, youtube/gear.json, youtube/videos/*.json, youtube/posts/*.md,
 *         youtube/scripts/*.md, and (if rendered) the pipeline's scenes.json for real chapter times.
 * Writes: videos/<slug>.html          companion landing page per video   (/videos/<slug>)
 *         videos/index.html           video hub                          (/videos)
 *         guides/<slug>.html          supporting blog posts              (/guides/<slug>)
 *         go.html                     /go/<slug> redirector catalog (from gear.json)
 *         sitemap-videos.xml          live pages only (+ video:video when the YouTube id is known)
 *         youtube/kits/<id>-<slug>.md paste-ready YouTube upload kit (title, description, pinned comment...)
 *         + "Watch the video" blocks on the money pages listed in crossLinkFrom (published videos only)
 *
 * Gate: a video page is LIVE (indexable, in sitemaps, listed on /videos) only when factCheck.status = "verified",
 *       its script has no [VERIFY] markers, and every gear item it uses has verify.status = "verified".
 *       Otherwise it is built as a noindex DRAFT for review, and its kit is stamped DO NOT UPLOAD.
 *       A live video is PUBLISHED once youtube.id is set: only then does it get the embed, the "Watch before
 *       you buy" callouts on money pages, {{video:}} cards in guides, and the --nav menu item.
 *
 * Usage:  node tools/build_videos.js          build everything
 *         node tools/build_videos.js --check  report status only, write nothing
 *         node tools/build_videos.js --nav    also add a "Videos" item to every page's main nav (run once, after the first video is published)
 */
const fs = require('fs');
const path = require('path');
const { ROOT, config, readJSON, esc, loadGear, amazonTarget, goHref, utmUrl, resolveRoute, page, upsertBlock } = require('./lib/site');
const { parseScript } = require('./lib/script');

const args = new Set(process.argv.slice(2));
const CHECK = args.has('--check');
const NAV = args.has('--nav');
const TODAY = new Date().toISOString().slice(0, 10);
const SITE = config.site;
const problems = [];
const warn = m => problems.push(m);
const write = (rel, content) => { if (CHECK) return; const fp = path.join(ROOT, rel); fs.mkdirSync(path.dirname(fp), { recursive: true }); fs.writeFileSync(fp, content); };

const gear = loadGear();
const G = key => gear.items[key];
const gName = key => (G(key) || {}).name || key;
const gearImg = (key, fallback) => {
  const img = (G(key) || {}).image || fallback || null;
  if (!img) return null;
  const fp = path.join(ROOT, img.replace(/^\/+/, ''));
  return fs.existsSync(fp) ? img : null;
};
const localVideoThumb = v => {
  const rel = `/images/videos/${v.id}-thumb.jpg`;
  return fs.existsSync(path.join(ROOT, rel.replace(/^\/+/, ''))) ? rel : null;
};
const videoThumb = v => {
  const y = v.youtube || {};
  if (y.id) return `https://i.ytimg.com/vi/${esc(y.id)}/maxresdefault.jpg`;
  const loc = localVideoThumb(v);
  return loc ? `${SITE}${loc}` : null;
};

// ---------- load videos ----------
const videos = fs.readdirSync(path.join(ROOT, 'youtube', 'videos')).filter(f => f.endsWith('.json')).sort()
  .map(f => ({ _file: f, ...readJSON(path.join('youtube', 'videos', f)) }));

function gearKeysOf(v) {
  const keys = new Set();
  for (const n of v.never || []) { if (n.gear) keys.add(n.gear); if (n.instead) keys.add(n.instead); }
  for (const b of v.best || []) keys.add(b.gear);
  for (const c of v.contenders || []) if (c.gear) keys.add(c.gear);
  for (const h of v.honorableMention || []) if (h.gear) keys.add(h.gear);
  for (const f of v.featured || []) if (f.gear) keys.add(f.gear);
  return [...keys];
}

function pipelineScenes(v) {
  const dir = path.join(config.pipelineDir, 'My Channels', config.pipelineChannel);
  if (!v.pipelineId || !fs.existsSync(dir)) return null;
  const folder = fs.readdirSync(dir).find(d => d.startsWith(`video-${String(v.pipelineId).padStart(2, '0')}-`));
  const fp = folder && path.join(dir, folder, 'scenes.json');
  if (!fp || !fs.existsSync(fp)) return null;
  try { return JSON.parse(fs.readFileSync(fp, 'utf8')); } catch (e) { return null; }
}

const fmt = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
const iso = s => { s = Math.round(s); const m = Math.floor(s / 60), x = s % 60; return `PT${m}M${x}S`; };

// Chapters: real (from rendered scenes.json durations) or estimated (from script word counts).
function chaptersFor(v, parsed) {
  const scenes = pipelineScenes(v);
  const intro = config.introSeconds || 0;
  let list = [], t = intro, last = null, real = false, total = 0;
  if (scenes && scenes.every(s => s.status === 'ok' && s.durationInSeconds)) {
    real = true;
    for (const s of scenes) { if (s.chapter !== last) { list.push({ t: list.length ? t : 0, label: s.chapter }); last = s.chapter; } t += s.durationInSeconds; }
    total = t + 4;
  } else if (parsed) {
    const wps = (config.wordsPerMinute || 150) / 60;
    for (const sec of parsed.sections) {
      list.push({ t: list.length ? t : 0, label: sec.chapter });
      t += sec.paragraphs.reduce((a, p) => a + p.text.split(/\s+/).length, 0) / wps + sec.paragraphs.length * 0.5;
    }
    total = t + 4;
  }
  // YouTube rules: first at 0:00, >= 3 chapters, each >= 10 s
  list = list.filter((c, i) => i === 0 || (c.t - list[i - 1].t) >= 10);
  return { list, real, total };
}

function status(v) {
  const keys = gearKeysOf(v);
  const missing = keys.filter(k => !G(k));
  const unverified = keys.filter(k => G(k) && (G(k).verify || {}).status !== 'verified');
  let parsed = null, openVerify = [];
  if (v.script && fs.existsSync(path.join(ROOT, v.script))) {
    parsed = parseScript(path.join(ROOT, v.script));
    openVerify = parsed.verify;
  } else warn(`${v.id}: script file not found (${v.script})`);
  const brokenLinks = (v.related || []).filter(r => r.href.startsWith('/') && !r.href.startsWith('/videos/') && !resolveRoute(r.href)).map(r => r.href);
  const live = (v.factCheck || {}).status === 'verified' && !missing.length && !unverified.length && !openVerify.length;
  const published = live && !!(v.youtube || {}).id;
  return { keys, missing, unverified, openVerify, parsed, brokenLinks, live, published };
}

// ---------- page building blocks ----------
const CSS = `
.rgv{max-width:960px;margin:0 auto;padding:2rem 1.25rem 4rem;color:var(--text)}
.rgv a{color:var(--primary)}
.rgv-crumbs{font-size:.8rem;color:var(--text-dim);margin-bottom:1rem}
.rgv-crumbs a{color:var(--text-dim);text-decoration:none}
.rgv h1{font-family:Montserrat,sans-serif;font-size:clamp(1.8rem,4.5vw,2.6rem);line-height:1.15;margin:.3rem 0 1rem}
.rgv h2{font-family:Montserrat,sans-serif;font-size:1.55rem;margin:3rem 0 1rem}
.rgv h3{font-family:Montserrat,sans-serif;font-size:1.25rem;margin:.2rem 0 .3rem}
.rgv h3 small{font-family:Inter,sans-serif;font-size:.85rem;color:var(--text-dim);font-weight:600;margin-left:.4rem}
.rgv p{line-height:1.75;color:#d4d4d8;margin:0 0 1rem}
.rgv ul:not([class]){margin:0 0 1.2rem 1.3rem;line-height:1.7;color:#d4d4d8}
.rgv h3:not(.x){margin:1.8rem 0 .5rem}
.rgv-entry h3{margin:.2rem 0 .3rem!important}
.rgv-entry p{margin:0 0 .6rem}
.rgv-draft{background:#3b0a0a;border:2px dashed #e74c3c;color:#fecaca;padding:1rem 1.2rem;border-radius:10px;margin:0 0 1.5rem;font-size:.92rem;line-height:1.6}
.rgv-draft b{color:#fff}
.rgv-disclosure{font-size:.82rem!important;color:var(--text-dim)!important;border-top:1px solid var(--border);padding-top:.6rem;margin-top:1rem}
.rgv-video{margin:2rem 0}
.rgv-embed{position:relative;aspect-ratio:16/9;background:#000 center/cover no-repeat;border-radius:14px;overflow:hidden;cursor:pointer;border:1px solid var(--border)}
.rgv-embed iframe{position:absolute;inset:0;width:100%;height:100%;border:0}
.rgv-play{position:absolute;inset:0;margin:auto;width:84px;height:60px;border-radius:14px;background:rgba(230,0,35,.92);display:flex;align-items:center;justify-content:center}
.rgv-play:before{content:"";border-style:solid;border-width:13px 0 13px 22px;border-color:transparent transparent transparent #fff;margin-left:5px}
.rgv-soon{background:var(--surface-card);border:1px solid var(--border);border-radius:14px;overflow:hidden}
.rgv-soon-thumb{width:100%;aspect-ratio:16/9;object-fit:cover;display:block;background:#0d0d0d}
.rgv-soon-bar{padding:1rem 1.35rem}
.rgv-soon strong{color:#fff}
.rgv-chapters{list-style:none;padding:0;margin:1rem 0 0;display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:.35rem .9rem}
.rgv-chapters button{background:none;border:0;color:var(--primary);font-weight:700;cursor:pointer;padding:0;margin-right:.45rem;font-family:inherit}
.rgv-chapters li{font-size:.9rem;color:#d4d4d8}
.rgv-swap{display:flex;flex-direction:column;gap:.6rem}
.rgv-swap-row{display:grid;grid-template-columns:2.2rem 1fr 1.4rem 1.1fr auto;align-items:center;gap:.7rem;background:var(--surface-card);border:1px solid var(--border);border-radius:12px;padding:.8rem 1rem}
.rgv-swap-row .rk{font-family:Montserrat,sans-serif;font-weight:800;color:var(--text-dim)}
.rgv-swap-row .skip{color:#fca5a5}
.rgv-swap-row .skip s{text-decoration-color:rgba(231,76,60,.7)}
.rgv-swap-row .buy{color:#bbf7d0;font-weight:700}
.rgv-swap-buy{display:flex;align-items:center;gap:.65rem}
.rgv-swap-buy img{width:56px;height:38px;object-fit:cover;border-radius:6px;border:1px solid var(--border);flex-shrink:0;background:#0d0d0d}
.rgv-swap-row .arrow{color:var(--text-dim);text-align:center}
.rgv-swap-row small{display:block;color:var(--text-dim);font-weight:400;font-size:.8rem}
@media(max-width:700px){.rgv-swap-row{grid-template-columns:2rem 1fr}.rgv-swap-row .arrow{display:none}.rgv-swap-row .buy,.rgv-swap-row .cta{grid-column:2}}
.rgv-entry{display:grid;grid-template-columns:3.2rem 1fr;gap:1rem;background:var(--surface-card);border:1px solid var(--border);border-radius:14px;padding:1.3rem 1.3rem 1.2rem;margin:1rem 0;scroll-margin-top:1rem}
.rgv-entry.has-img{grid-template-columns:3rem 190px 1fr}
.rgv-entry-img img{width:100%;aspect-ratio:16/10;object-fit:cover;border-radius:10px;border:1px solid var(--border);display:block;background:#0d0d0d}
@media(max-width:740px){.rgv-entry.has-img{grid-template-columns:1fr}.rgv-entry.has-img .rgv-rank{font-size:1.4rem}}
.rgv-hero-img{margin:1.5rem 0;border-radius:14px;overflow:hidden;border:1px solid var(--border);background:#0d0d0d}
.rgv-hero-img img{width:100%;height:auto;aspect-ratio:16/9;object-fit:cover;display:block}
.rgv-entry.skip{border-left:4px solid var(--accent-red)}
.rgv-entry.buy{border-left:4px solid var(--accent-green)}
.rgv-rank{font-family:Montserrat,sans-serif;font-size:2rem;font-weight:800;color:var(--text-dim);line-height:1}
.rgv-tag{display:inline-block;font-size:.7rem;font-weight:800;letter-spacing:1px;text-transform:uppercase;padding:.2rem .55rem;border-radius:4px}
.rgv-tag.skip{background:rgba(231,76,60,.15);color:#fca5a5}
.rgv-tag.buy{background:rgba(46,204,113,.15);color:#86efac}
.rgv-headline{font-weight:700;color:#fff!important;margin:.1rem 0 .5rem}
.rgv-specs{list-style:none;padding:0;margin:.6rem 0;display:flex;flex-wrap:wrap;gap:.4rem}
.rgv-specs li{background:rgba(255,255,255,.04);border:1px solid var(--border);border-radius:999px;padding:.25rem .7rem;font-size:.82rem;color:#e4e4e7}
.rgv-specs b{color:var(--text-dim);font-weight:600;margin-right:.3rem}
.rgv-instead,.rgv-cta{display:flex;flex-wrap:wrap;align-items:center;gap:.6rem 1rem;margin-top:.8rem;padding-top:.8rem;border-top:1px solid var(--border)}
.rgv .btn-amazon{display:inline-block;padding:.65rem 1.1rem;border-radius:8px;text-decoration:none;font-size:.95rem}
.rgv-answers{font-size:.88rem!important;color:var(--text-dim)!important}
.rgv-checklist{counter-reset:c;list-style:none;padding:0}
.rgv-checklist li{counter-increment:c;position:relative;padding:.8rem 1rem .8rem 3rem;background:var(--surface-card);border:1px solid var(--border);border-radius:10px;margin:.5rem 0;line-height:1.55}
.rgv-checklist li:before{content:counter(c);position:absolute;left:1rem;top:.75rem;font-family:Montserrat,sans-serif;font-weight:800;color:var(--primary)}
.rgv-faq details{border-top:1px solid var(--border);padding:1rem 0}
.rgv-faq summary{cursor:pointer;font-weight:700;color:#fff}
.rgv-faq details p{margin:.6rem 0 0}
.rgv-method{background:rgba(255,255,255,.02);border:1px solid var(--border);border-radius:12px;padding:1rem 1.25rem;margin-top:3rem}
.rgv-method h2{font-size:1.1rem;margin:0 0 .4rem}
.rgv-method p{font-size:.9rem}
.rgv-related{list-style:none;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:.6rem}
.rgv-related a{display:block;background:var(--surface-card);border:1px solid var(--border);border-radius:10px;padding:.9rem 1rem;text-decoration:none;color:#fff;font-weight:600}
.rgv-related a:hover{border-color:var(--border-hover)}
.rgv-hub{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:1rem}
.rgv-hub a{display:block;text-decoration:none;color:#fff;background:var(--surface-card);border:1px solid var(--border);border-radius:14px;overflow:hidden}
.rgv-hub img{width:100%;aspect-ratio:16/9;object-fit:cover;display:block;background:#111}
.rgv-hub span{display:block;padding:.9rem 1rem;font-weight:700;line-height:1.35}
`;

const CLICK_JS = `
    <script>
    (function(){
      try { var s = new URLSearchParams(location.search).get('utm_source'); if (s) sessionStorage.setItem('rg_src', s); } catch (e) {}
      document.addEventListener('click', function (e) {
        var a = e.target.closest && e.target.closest('a[data-go]'); if (!a) return;
        try { var s = sessionStorage.getItem('rg_src'); if (s && a.href.indexOf('src=') < 0) a.href += (a.href.indexOf('?') < 0 ? '?' : '&') + 'src=' + encodeURIComponent(s); } catch (e) {}
      }, true);
      var box = document.querySelector('.rgv-embed'); if (!box) return;
      function load(t) {
        box.innerHTML = '<iframe src="https://www.youtube-nocookie.com/embed/' + encodeURIComponent(box.dataset.id) + '?autoplay=1&rel=0' + (t ? '&start=' + t : '') + '" title="' + String(box.dataset.title).replace(/"/g, '&quot;') + '" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>';
      }
      box.addEventListener('click', function () { if (!box.querySelector('iframe')) load(0); });
      document.querySelectorAll('[data-t]').forEach(function (b) { b.addEventListener('click', function () { load(+b.dataset.t); box.scrollIntoView({ behavior: 'smooth', block: 'center' }); }); });
    })();
    </script>`;

function cta(slug, pos, vid, label = 'Check price on Amazon') {
  return `<a class="btn-amazon cta-check-price" href="${esc(goHref(slug, pos, vid))}" target="_blank" rel="sponsored nofollow noopener" data-go>${esc(label)}</a>`;
}
const priceTag = key => { const p = (G(key) || {}).price; return p && p.label && p.label !== 'check' ? `<small>${esc(p.label.startsWith('~') || /^(under|close|a few|check)/.test(p.label) ? p.label : '≈ ' + p.label)}</small>` : ''; };

function specList(key) {
  const s = (G(key) || {}).specs || {};
  const rows = [['Top', s.top], ['Back & sides', s.backSides], ['Body', s.body], ['Scale', s.scale], ['Electronics', s.electronics], ['Made in', s.made]].filter(r => r[1] && r[1] !== 'check');
  return rows.length ? `<ul class="rgv-specs">${rows.map(r => `<li><b>${esc(r[0])}</b>${esc(r[1])}</li>`).join('')}</ul>` : '';
}

function videoBlock(v, chapters) {
  const y = v.youtube || {};
  if (!y.id) {
    const thumb = localVideoThumb(v);
    return `<section class="rgv-video"><div class="rgv-soon">${thumb ? `<img class="rgv-soon-thumb" src="${esc(thumb)}" alt="${esc((y && y.title) || v.seo.h1)}" width="1280" height="720" loading="eager">` : ''}<div class="rgv-soon-bar"><strong>🎬 The video for this guide premieres soon.</strong>
      <p style="margin:.4rem 0 0">Every pick below is covered in it. <a href="${esc(config.channelUrl)}?sub_confirmation=1" rel="noopener" target="_blank">Subscribe on YouTube</a> to catch it.</p></div></div></section>`;
  }
  const ch = chapters && chapters.real ? chapters.list : [];
  return `<section class="rgv-video">
      <div class="rgv-embed" data-id="${esc(y.id)}" data-title="${esc(y.title)}" style="background-image:url('https://i.ytimg.com/vi/${esc(y.id)}/hqdefault.jpg')" role="button" aria-label="Play video: ${esc(y.title)}"><span class="rgv-play"></span></div>
      ${ch.length ? `<ol class="rgv-chapters">${ch.map(c => `<li><button type="button" data-t="${Math.round(c.t)}">${fmt(c.t)}</button>${esc(c.label)}</li>`).join('')}</ol>` : ''}
    </section>`;
}

function renderWorstBest(v, st, chapters) {
  const vid = v.id;
  const bestKeys = new Set((v.best || []).map(b => b.gear));
  const neverName = n => n.gear ? gName(n.gear) : n.name;
  const insteadLink = k => bestKeys.has(k) ? `<a href="#buy-${k}">${esc(gName(k))}</a>` : (G(k) && G(k).sitePage ? `<a href="${esc(G(k).sitePage)}">${esc(gName(k))}</a>` : esc(gName(k)));
  const nCount = (v.never || []).length, bCount = (v.best || []).length;

  const swap = `<section id="swap"><h2>Skip this → buy this instead</h2>
      <div class="rgv-swap">${(v.never || []).map(n => {
        const buyImg = gearImg(n.instead);
        return `
        <div class="rgv-swap-row"><span class="rk">#${n.rank}</span><span class="skip"><s>${esc(neverName(n))}</s><small>${esc(n.headline)}</small></span><span class="arrow">→</span><span class="buy"><span class="rgv-swap-buy">${buyImg ? `<img src="${esc(buyImg)}" alt="${esc(gName(n.instead))}" width="56" height="38" loading="lazy">` : ''}<span>${insteadLink(n.instead)}<small>${esc(((G(n.instead) || {}).price || {}).label || '')}</small></span></span></span><span class="cta">${cta(n.instead, `swap-${n.rank}`, vid, 'Check price')}</span></div>`;
      }).join('')}
      </div></section>`;

  const neverHtml = `<section id="skip"><h2>The ${nCount} to skip</h2>${(v.never || []).map(n => {
      const img = gearImg(n.gear, n.image);
      return `
      <article class="rgv-entry skip${img ? ' has-img' : ''}" id="skip-${n.gear || 'r' + n.rank}">
        <div class="rgv-rank">#${n.rank}</div>
        ${img ? `<div class="rgv-entry-img"><img src="${esc(img)}" alt="${esc(neverName(n))}" width="640" height="400" loading="lazy"></div>` : ''}
        <div>
          <span class="rgv-tag skip">Skip</span>
          <h3>${esc(neverName(n))} ${n.gear ? priceTag(n.gear) : ''}</h3>
          <p class="rgv-headline">${esc(n.headline)}</p>
          ${n.gear ? specList(n.gear) : ''}
          <p>${esc(n.problem)}</p>
          ${n.check ? `<p><strong>Check it yourself:</strong> ${esc(n.check)}</p>` : ''}
          ${n.fineFor ? `<p><strong>Actually fine for:</strong> ${esc(n.fineFor)}</p>` : ''}
          ${n.instead ? `<div class="rgv-instead"><span>Buy instead: <strong>${insteadLink(n.instead)}</strong></span>${cta(n.instead, `skip-${n.rank}-instead`, vid)}</div>` : ''}
        </div>
      </article>`;
    }).join('')}</section>`;

  const bestHtml = `<section id="buy"><h2>The ${bCount} worth your money</h2>${(v.best || []).map(b => {
      const answers = [...new Set([...(b.answers || []), ...(v.never || []).filter(n => n.instead === b.gear && n.gear).map(n => n.gear)])];
      const it = G(b.gear) || {};
      const img = gearImg(b.gear, b.image);
      return `
      <article class="rgv-entry buy${img ? ' has-img' : ''}" id="buy-${b.gear}">
        <div class="rgv-rank">#${b.rank}</div>
        ${img ? `<div class="rgv-entry-img"><img src="${esc(img)}" alt="${esc(it.name || b.gear)}" width="640" height="400" loading="lazy"></div>` : ''}
        <div>
          <span class="rgv-tag buy">Worth it</span>
          <h3>${esc(it.name || b.gear)} ${priceTag(b.gear)}</h3>
          <p class="rgv-headline">${esc(b.headline)}</p>
          ${specList(b.gear)}
          <p>${esc(b.why)}</p>
          ${b.bestFor ? `<p><strong>Best for:</strong> ${esc(b.bestFor)}</p>` : ''}
          ${answers.length ? `<p class="rgv-answers">The better buy than: ${answers.map(k => `<a href="#skip-${k}">${esc(gName(k))}</a>`).join(', ')}</p>` : ''}
          <div class="rgv-cta">${cta(b.gear, `buy-${b.rank}`, vid)}${it.sitePage && resolveRoute(it.sitePage) ? `<a href="${esc(it.sitePage)}">Full ${esc(it.name)} comparison →</a>` : ''}</div>
        </div>
      </article>`; }).join('')}</section>`;

  return { swap, neverHtml, bestHtml };
}

function renderComparison(v, st, chapters) {
  const vid = v.id;
  const contenders = v.contenders || [];
  const diffs = v.differences || [];

  const swap = `<section id="compare"><h2>Side-by-side comparison</h2>
      <div class="rgv-swap">${contenders.map((c, idx) => {
        const it = G(c.gear) || {};
        const img = gearImg(c.gear, c.image);
        return `
        <div class="rgv-swap-row"><span class="rk">${String.fromCharCode(65 + idx)}</span><span class="buy"><span class="rgv-swap-buy">${img ? `<img src="${esc(img)}" alt="${esc(it.name || c.gear)}" width="56" height="38" loading="lazy">` : ''}<span><a href="#pick-${c.gear}">${esc(it.name || c.gear)}</a><small>${esc(c.label || '')}</small></span></span></span><span class="arrow">·</span><span style="color:#d4d4d8;font-size:.9rem">${esc((it.price || {}).label || '')}<small>${esc(((it.specs || {}).backSides) || '')}</small></span><span class="cta">${cta(c.gear, `cmp-top-${idx + 1}`, vid, 'Check price')}</span></div>`;
      }).join('')}
      </div></section>`;

  const diffTable = diffs.length ? `<section id="specs"><h2>What's identical vs. what actually differs</h2>
      <div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:.95rem">
        <thead><tr>
          <th style="text-align:left;padding:.65rem .8rem;border-bottom:2px solid var(--border)">Spec / Factor</th>
          ${contenders.map(c => `<th style="text-align:left;padding:.65rem .8rem;border-bottom:2px solid var(--border)">${esc(gName(c.gear || ''))}</th>`).join('')}
        </tr></thead>
        <tbody>${diffs.map(d => `
          <tr>
            <td style="padding:.65rem .8rem;border-bottom:1px solid var(--border);font-weight:700;color:#fff">${esc(d.category)}</td>
            ${(Array.isArray(d.values) ? d.values : [d.left, d.right]).map(val => `<td style="padding:.65rem .8rem;border-bottom:1px solid var(--border);color:#d4d4d8">${esc(val)}</td>`).join('')}
          </tr>`).join('')}
        </tbody>
      </table></div></section>` : '';

  const bestHtml = `<section id="breakdown"><h2>Model breakdown</h2>${contenders.map((c, idx) => {
      const it = G(c.gear) || {};
      const img = gearImg(c.gear, c.image);
      return `
      <article class="rgv-entry buy${img ? ' has-img' : ''}" id="pick-${c.gear}">
        <div class="rgv-rank">${String.fromCharCode(65 + idx)}</div>
        ${img ? `<div class="rgv-entry-img"><img src="${esc(img)}" alt="${esc(it.name || c.gear)}" width="640" height="400" loading="lazy"></div>` : ''}
        <div>
          <span class="rgv-tag buy">${esc(c.label || 'Contender')}</span>
          <h3>${esc(it.name || c.gear)} ${priceTag(c.gear)}</h3>
          <p class="rgv-headline">${esc(c.headline || '')}</p>
          ${specList(c.gear)}
          <p>${esc(c.why || '')}</p>
          ${c.bestFor ? `<p><strong>Best for:</strong> ${esc(c.bestFor)}</p>` : ''}
          ${c.watchOut ? `<p><strong>Watch out for:</strong> ${esc(c.watchOut)}</p>` : ''}
          <div class="rgv-cta">${cta(c.gear, `cmp-card-${idx + 1}`, vid)}${it.sitePage && resolveRoute(it.sitePage) ? `<a href="${esc(it.sitePage)}">Full ${esc(it.name)} guide →</a>` : ''}</div>
        </div>
      </article>`;
    }).join('')}${(v.honorableMention || []).map(h => {
      const it = G(h.gear) || {};
      return `
      <article class="rgv-entry" id="pick-${h.gear}">
        <div class="rgv-rank">+</div>
        <div>
          <span class="rgv-tag buy">${esc(h.label || 'Also worth knowing')}</span>
          <h3>${esc(it.name || h.gear)} ${priceTag(h.gear)}</h3>
          <p class="rgv-headline">${esc(h.headline || '')}</p>
          ${specList(h.gear)}
          <p>${esc(h.why || '')}</p>
          <div class="rgv-cta">${cta(h.gear, 'cmp-bonus', vid)}</div>
        </div>
      </article>`;
    }).join('')}</section>`;

  return { swap, neverHtml: diffTable, bestHtml };
}

function renderDocumentary(v, st, chapters) {
  const vid = v.id;
  const featured = v.featured || [];
  const cols = v.tableColumns || [];
  const rows = v.tableRows || [];
  const findings = v.findings || [];

  const tableHtml = rows.length ? `<section id="decoder"><h2>${esc(v.tableTitle || 'Factory & serial-number reference')}</h2>
      <div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:.95rem">
        <thead><tr>${cols.map(c => `<th style="text-align:left;padding:.65rem .8rem;border-bottom:2px solid var(--border)">${esc(c)}</th>`).join('')}</tr></thead>
        <tbody>${rows.map(r => `<tr>${r.map((cell, ci) => `<td style="padding:.65rem .8rem;border-bottom:1px solid var(--border);${ci === 0 ? 'font-weight:700;color:#fff' : 'color:#d4d4d8'}">${esc(cell)}</td>`).join('')}</tr>`).join('')}</tbody>
      </table></div></section>` : '';

  const findingsHtml = findings.length ? `<section id="story"><h2>What the paper trail shows</h2>${findings.map(f => `
      <div style="background:var(--surface-card);border:1px solid var(--border);border-left:4px solid var(--primary);border-radius:12px;padding:1.15rem 1.3rem;margin:.9rem 0">
        <h3 style="margin:0 0 .45rem">${esc(f.heading)}</h3>
        <p style="margin:0">${esc(f.body)}</p>
      </div>`).join('')}</section>` : '';

  const featuredHtml = featured.length ? `<section id="tiers"><h2>Current lineup: what the factory spec budget actually buys</h2>${featured.map((f, idx) => {
      const it = G(f.gear) || {};
      const img = gearImg(f.gear, f.image);
      return `
      <article class="rgv-entry buy${img ? ' has-img' : ''}" id="pick-${f.gear}">
        <div class="rgv-rank">#${idx + 1}</div>
        ${img ? `<div class="rgv-entry-img"><img src="${esc(img)}" alt="${esc(it.name || f.gear)}" width="640" height="400" loading="lazy"></div>` : ''}
        <div>
          <span class="rgv-tag buy">${esc(f.label || 'Tier')}</span>
          <h3>${esc(it.name || f.gear)} ${priceTag(f.gear)}</h3>
          <p class="rgv-headline">${esc(f.headline || '')}</p>
          ${specList(f.gear)}
          <p>${esc(f.why || '')}</p>
          ${f.bestFor ? `<p><strong>Best for:</strong> ${esc(f.bestFor)}</p>` : ''}
          <div class="rgv-cta">${cta(f.gear, `doc-tier-${idx + 1}`, vid)}${it.sitePage && resolveRoute(it.sitePage) ? `<a href="${esc(it.sitePage)}">Read full comparison →</a>` : ''}</div>
        </div>
      </article>`;
    }).join('')}</section>` : '';

  return { swap: tableHtml, neverHtml: findingsHtml, bestHtml: featuredHtml };
}

function renderVideoPage(v, st) {
  const canonical = `${SITE}/videos/${v.slug}`;
  const y = v.youtube || {};
  const chapters = chaptersFor(v, st.parsed);
  const { swap, neverHtml, bestHtml } = v.format === 'comparison'
    ? renderComparison(v, st, chapters)
    : v.format === 'documentary'
    ? renderDocumentary(v, st, chapters)
    : renderWorstBest(v, st, chapters);
  const draft = !st.live;
  const ogImage = videoThumb(v) || `${SITE}/images/pinterest_acoustic_guitars.png`;
  const updated = new Date((v.updated || TODAY) + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

  const draftBanner = draft ? `<div class="rgv-draft"><b>DRAFT — not indexed, not linked from the site.</b> This page goes live when the fact-check is done:
      ${st.openVerify.length ? `${st.openVerify.length} [VERIFY] markers left in the script; ` : ''}${st.unverified.length ? `${st.unverified.length} products not yet verified (${st.unverified.map(gName).join(', ')}); ` : ''}factCheck.status = "${esc((v.factCheck || {}).status)}". See youtube/WORKFLOW.md, step 3.</div>` : '';

  const body = `
    <main class="rgv">
      <div class="rgv-crumbs"><a href="/">Home</a> › <a href="/videos">Videos</a> › ${esc(v.seo.h1)}</div>
      ${draftBanner}
      <h1>${esc(v.seo.h1)}</h1>
      <div class="author-byline"><span>Researched by <a href="${esc(config.author.url)}">${esc(config.author.name)}</a></span><span>·</span><span>Method: spec sheets, street prices &amp; owner reviews</span><span>·</span><span>Updated ${esc(updated)}</span></div>
      <p class="rgv-disclosure">As an Amazon Associate we earn from qualifying purchases. "Check price" buttons open Amazon through reviewsguitar.com/go/ so we can count clicks — your price is the same.</p>
      <div class="geo-short-answer"><span class="geo-short-answer-label">⚡ Short answer</span><p>${esc(v.shortAnswer)}</p></div>
      ${videoBlock(v, chapters)}
      ${swap}
      <h2>Why these picks</h2>
      <p>${esc(v.intro)}</p>
      ${neverHtml}
      ${bestHtml}
      <section id="pattern"><h2>${v.format === 'worst-best' ? 'The pattern behind both lists' : 'The bottom line'}</h2><p>${esc(v.pattern)}</p></section>
      <section id="checklist"><h2>Before you buy: ${(v.checklist || []).length} checks</h2><ol class="rgv-checklist">${(v.checklist || []).map(c => `<li>${esc(c)}</li>`).join('')}</ol></section>
      <section id="faq" class="rgv-faq"><h2>FAQ</h2>${(v.faq || []).map(f => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}</section>
      <section class="rgv-method"><h2>How we picked</h2><p>Picks come from manufacturer spec sheets, current US street prices and patterns in owner reviews — not from a lab. Prices are approximate, change often, and were checked at the time of writing; the button always shows today's price. We name products to skip because the price asks you to pay for something that doesn't improve the guitar, not because they're defective.</p></section>
      ${(() => { const rel = (v.related || []).filter(r => !st.brokenLinks.includes(r.href) && (!r.href.startsWith('/videos/') || LIVE_SLUGS.has(r.href.slice(8)))); return rel.length ? `<section id="related"><h2>Keep reading</h2><ul class="rgv-related">${rel.map(r => `<li><a href="${esc(r.href)}">${esc(r.label)}</a></li>`).join('')}</ul></section>` : ''; })()}
    </main>`;

  const schema = [
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: SITE + '/' },
      { '@type': 'ListItem', position: 2, name: 'Videos', item: SITE + '/videos' },
      { '@type': 'ListItem', position: 3, name: v.seo.h1, item: canonical }] },
    { '@context': 'https://schema.org', '@type': 'Article', headline: v.seo.h1, description: v.seo.metaDescription, image: ogImage,
      author: { '@type': 'Person', name: config.author.name, url: SITE + config.author.url },
      publisher: { '@type': 'Organization', name: 'ReviewsGuitar.com', url: SITE },
      datePublished: y.publishDate || v.updated || TODAY, dateModified: v.updated || TODAY, mainEntityOfPage: canonical },
    y.id ? Object.assign({ '@context': 'https://schema.org', '@type': 'VideoObject', name: y.title, description: v.seo.metaDescription,
      thumbnailUrl: [`https://i.ytimg.com/vi/${y.id}/maxresdefault.jpg`, `https://i.ytimg.com/vi/${y.id}/hqdefault.jpg`],
      uploadDate: y.publishDate || v.updated || TODAY, embedUrl: `https://www.youtube.com/embed/${y.id}`, url: `https://www.youtube.com/watch?v=${y.id}` },
      y.durationSeconds ? { duration: iso(y.durationSeconds) } : {},
      chapters.real ? { hasPart: chapters.list.map((c, i, a) => ({ '@type': 'Clip', name: c.label, startOffset: Math.round(c.t), endOffset: Math.round(a[i + 1] ? a[i + 1].t : (y.durationSeconds || chapters.total)), url: `https://www.youtube.com/watch?v=${y.id}&t=${Math.round(c.t)}s` })) } : {}) : null,
    { '@context': 'https://schema.org', '@type': 'ItemList', name: v.format === 'comparison' ? `Compared: ${v.seo.h1}` : v.format === 'documentary' ? `Featured in ${v.seo.h1}` : `Worth buying: ${v.seo.h1}`, itemListOrder: 'https://schema.org/ItemListOrderDescending',
      itemListElement: (v.format === 'comparison' ? (v.contenders || []) : v.format === 'documentary' ? (v.featured || []) : (v.best || [])).map((b, i) => ({ '@type': 'ListItem', position: i + 1, name: gName(b.gear), url: `${canonical}#${v.format === 'worst-best' ? 'buy' : 'pick'}-${b.gear}` })) },
    (v.faq || []).length ? { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: v.faq.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) } : null
  ];

  let title = v.seo.title.length <= 52 ? `${v.seo.title} | ReviewsGuitar` : v.seo.title;
  if (title.length > 70) warn(`${v.id}: <title> is ${title.length} chars (max 70)`);
  if ((v.seo.metaDescription || '').length > 160) warn(`${v.id}: meta description is ${v.seo.metaDescription.length} chars (max 160)`);
  return page({ title, description: v.seo.metaDescription, canonical, robots: draft ? 'noindex, nofollow' : undefined, ogImage, schema, css: CSS, body, scripts: CLICK_JS });
}

// ---------- YouTube upload kit ----------
function renderKit(v, st) {
  const y = v.youtube || {};
  const ch = chaptersFor(v, st.parsed);
  const camp = v.campaign || v.id;
  const landing = content => utmUrl(`/videos/${v.slug}`, { campaign: camp, medium: 'video_desc', content });
  const go = (slug, content, medium = 'video_desc') => utmUrl(`/go/${slug}`, { campaign: camp, medium, content });
  const nev = v.never || [], best = v.best || [], contenders = v.contenders || [], bonus = v.honorableMention || [], featured = v.featured || [];
  const firstLine = (v.intro || '').split(/(?<=[.!?])\s+/)[0];
  const isCmp = v.format === 'comparison';
  const isDoc = v.format === 'documentary';

  const gearBlock = isCmp
    ? [
        '🎸 GUITARS COMPARED (today\'s price)',
        ...contenders.map((c, i) => `${i + 1}. ${gName(c.gear)}${c.label ? ' (' + c.label + ')' : ''}: ${go(c.gear, `cmp_${i + 1}`)}`),
        ...bonus.map((h, i) => `+ Also mentioned — ${gName(h.gear)}: ${go(h.gear, `bonus_${i + 1}`)}`)
      ]
    : isDoc
    ? [
        '🎸 MODELS & TIERS FEATURED (today\'s price)',
        ...featured.map((f, i) => `${i + 1}. ${gName(f.gear)}${f.label ? ' (' + f.label + ')' : ''}: ${go(f.gear, `doc_${i + 1}`)}`)
      ]
    : [
        '🚫 SKIP → ✅ BUY INSTEAD',
        // link only swap targets that aren't on the best list (best-list links follow) — keeps the description under 5,000 chars
        ...nev.map(n => `#${n.rank} ${n.gear ? gName(n.gear) : n.name} → ${gName(n.instead)}${best.some(b => b.gear === n.instead) ? '' : ': ' + go(n.instead, `swap_${n.rank}`)}`),
        '',
        '✅ WORTH YOUR MONEY (today\'s price)',
        ...best.map(b => `#${b.rank} ${gName(b.gear)}: ${go(b.gear, `best_${b.rank}`)}`)
      ];

  const desc = [
    firstLine,
    `👉 ${isDoc ? 'Full factory & serial-number decoder + today\'s prices' : 'Full spec-by-spec breakdown & today\'s prices'}: ${landing('top_link')}`,
    '',
    ...gearBlock,
    '',
    ch.list.length >= 3 ? `⏱️ CHAPTERS${ch.real ? '' : ' (ESTIMATED — rebuild after render for real times)'}` : '',
    ...(ch.list.length >= 3 ? ch.list.map(c => `${fmt(c.t)} ${c.label}`) : []),
    '',
    `✔️ BEFORE YOU BUY: ${(v.checklist || []).join(' ')}`,
    '',
    isDoc
      ? 'Sources: Fender official history & support docs, trade press (Guitar World, Reverb), manufacturer spec sheets, and live US street prices.'
      : 'How we pick: manufacturer spec sheets, US street prices and owner reviews — not lab tests. Prices are approximate at the time of recording and change often.',
    '',
    'As an Amazon Associate I earn from qualifying purchases. Links marked /go/ open Amazon; buying through them supports the channel at no extra cost to you.',
    '',
    isDoc
      ? 'Flip your headstock and drop your serial prefix in the comments — let\'s see where yours was built!'
      : isCmp
      ? 'Which one would you pick — and why? Tell us in the comments.'
      : 'Which guitar on this list surprised you most? Tell us in the comments.',
    '',
    (y.hashtags || []).join(' ')
  ].filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n');

  const top = best[best.length - 1], value = best[0];
  const pin = isCmp
    ? [
        '⚡ Quick links (today\'s prices):',
        ...contenders.map((c, i) => `🎸 ${gName(c.gear)}: ${go(c.gear, `pin_cmp_${i + 1}`, 'pinned_comment')}`),
        `📋 Full spec breakdown + buyer's checklist: ${utmUrl(`/videos/${v.slug}`, { campaign: camp, medium: 'pinned_comment', content: 'pin_full_list' })}`,
        '(As an Amazon Associate I earn from qualifying purchases.)'
      ].filter(Boolean).join('\n')
    : isDoc
    ? [
        '⚡ Quick links (factory decoder + today\'s prices):',
        `🔎 Serial-number decoder table + full sources: ${utmUrl(`/videos/${v.slug}`, { campaign: camp, medium: 'pinned_comment', content: 'pin_decoder' })}`,
        ...featured.slice(-2).map((f, i) => `🎸 ${gName(f.gear)}: ${go(f.gear, `pin_doc_${i + 1}`, 'pinned_comment')}`),
        '(As an Amazon Associate I earn from qualifying purchases.)'
      ].filter(Boolean).join('\n')
    : [
        '⚡ Quick links (today\'s prices):',
        top ? `🏆 #1 pick — ${gName(top.gear)}: ${go(top.gear, 'pin_top_pick', 'pinned_comment')}` : '',
        value && value !== top ? `💰 Best value — ${gName(value.gear)}: ${go(value.gear, 'pin_best_value', 'pinned_comment')}` : '',
        `📋 All ${nev.length + best.length} guitars + the checklist: ${utmUrl(`/videos/${v.slug}`, { campaign: camp, medium: 'pinned_comment', content: 'pin_full_list' })}`,
        '(As an Amazon Associate I earn from qualifying purchases.)'
      ].filter(Boolean).join('\n');

  const tags = (y.tags || []).join(', ');
  const minutes = ch.total ? (ch.total / 60).toFixed(1) : '?';
  const blocked = !st.live;
  const md = `# Upload kit — ${v.id}: ${y.title}

${blocked ? `> ⛔ **DRAFT — DO NOT UPLOAD.** Fact-check is not finished: ${st.openVerify.length} [VERIFY] markers in the script, ${st.unverified.length} unverified products (${st.unverified.map(gName).join(', ') || 'none'}), factCheck.status = "${(v.factCheck || {}).status}". Links below already work (Amazon search fallback) but specs may change after verification.\n` : '> ✅ Fact-checked. Upload, then paste the YouTube video ID into `youtube/videos/' + v._file + '` → `youtube.id`, set `status: "published"`, and run `node tools/build_videos.js`.\n'}
- Companion page: ${SITE}/videos/${v.slug} ${blocked ? '(noindex draft until verified)' : ''}
- Estimated runtime: **${minutes} min** ${ch.real ? '(from rendered scenes)' : '(from script word count at ' + (config.wordsPerMinute || 150) + ' wpm)'}${Number(minutes) < 12 ? ' — slightly under the 12–20 min target; ElevenLabs pacing and scene gaps usually decide the final length, so check the rendered duration' : ''}
- Pipeline: \`node pipeline.js --channel ${config.pipelineChannel} --video ${v.pipelineId} --action all\` (after \`node tools/script_to_scenes.js ${v.id}\`)
- GA4 campaign: \`${camp}\`

## 1. Title (pick one, test the other with YouTube's A/B "Test & compare")
\`\`\`text
${y.title}
\`\`\`
Alternates: ${(y.altTitles || []).map(t => `\`${t}\``).join(' · ')}

## 2. Thumbnail
- Text: **${y.thumbnail?.text || ''}**
- Brief: ${y.thumbnail?.brief || ''}
- Image prompt (pipeline / Higgsfield): \`${y.thumbnail?.prompt || ''}\`
- Rule: one guitar, one warning word, one arrow or price tag. No fake brand logos.

## 3. Description (paste as-is — ${desc.length} / 5000 chars${desc.length > 5000 ? ' ⚠️ TOO LONG' : ''})
\`\`\`text
${desc}
\`\`\`

## 4. Pinned comment (post and pin right after publishing)
\`\`\`text
${pin}
\`\`\`

## 5. Tags (Studio → Tags)
\`\`\`text
${tags}
\`\`\`

## 6. Cards & end screen
${(y.cards || []).map(c => `- Card at **${c.at}** → ${c.video}`).join('\n') || '- (none)'}
- End screen: "Best for viewer" video + Subscribe. Point the end screen at the next worst/best list once it exists.

## 7. After publishing (same day)
1. Paste the video ID into \`youtube/videos/${v._file}\` → \`youtube.id\`, add \`publishDate\` and \`durationSeconds\`, set \`status: "published"\`.
2. \`node tools/build_videos.js\` — embeds the video, adds VideoObject + key moments, cross-links the money pages, updates sitemaps.
3. Push to deploy, then request indexing for ${SITE}/videos/${v.slug} in Search Console.
4. Click every /go/ link in the live description once (they should land on the right Amazon product page).
`;
  return { md, desc, pin, ch, tags };
}

const FORMAT_PLAYLIST = {
  'worst-best': 'Guitars To NEVER Buy (And What\'s Worth Your Money)',
  'comparison': 'Honest Guitar Comparisons (2026 Buying Guides)',
  'documentary': 'Who Really Makes Your Guitar? (Factory Documentaries)'
};

function buildKitJson(v, st, kitData) {
  const y = v.youtube || {};
  const { desc, pin, ch, tags } = kitData;
  const chapters = (ch.list || []).map(c => ({ at: fmt(c.t), label: c.label, seconds: Math.round(c.t) }));
  const byId = Object.fromEntries(videos.map(x => [x.id, x]));
  const cards = (y.cards || []).map(c => {
    const m = String(c.video || '').match(/^(v\d+)\b/i);
    const target = m ? byId[m[1].toLowerCase()] : null;
    const chMatch = chapters.find(x => x.label.toLowerCase() === String(c.at || '').toLowerCase()) ||
      chapters.find(x => x.label.toLowerCase().includes(String(c.at || '').toLowerCase()));
    return {
      at: c.at,
      seconds: chMatch ? chMatch.seconds : null,
      videoLabel: c.video,
      targetVideoId: target ? target.id : null,
      targetYoutubeId: target?.youtube?.id || null,
      targetTitle: target?.youtube?.title || null
    };
  });
  const defaultEndTargetId = v.id === 'v01' ? 'v02' : v.id === 'v02' ? 'v03' : 'v01';
  const endTarget = byId[defaultEndTargetId] || videos.find(x => x.id !== v.id && x.youtube?.id) || null;
  const playlistTitle = y.playlist || FORMAT_PLAYLIST[v.format] || FORMAT_PLAYLIST['worst-best'];
  const thumbRel = `images/videos/${v.id}-thumb.jpg`;
  return {
    id: v.id,
    pipelineId: v.pipelineId,
    slug: v.slug,
    videoFile: v._file,
    format: v.format,
    status: v.status,
    live: !!st.live,
    youtubeId: y.id || null,
    campaign: v.campaign || v.id,
    companionUrl: `${SITE}/videos/${v.slug}`,
    mp4Path: `E:\\reviewsguitar-pipeline\\out\\reviewsguitars_video_${v.pipelineId}.mp4`,
    thumbnailPath: thumbRel,
    thumbnailAbsPath: path.join(ROOT, thumbRel),
    title: y.title,
    altTitles: y.altTitles || [],
    description: desc,
    pinnedComment: pin,
    tags: y.tags || [],
    tagsCsv: tags,
    playlist: playlistTitle,
    chapters,
    durationSeconds: Math.round(ch.total || 0),
    cards,
    endScreen: {
      template: '1 video, 1 playlist, 1 subscribe',
      playlistTitle,
      targetVideoId: endTarget ? endTarget.id : null,
      targetYoutubeId: endTarget?.youtube?.id || null,
      targetTitle: endTarget?.youtube?.title || null
    }
  };
}

// ---------- blog posts (youtube/posts/*.md) ----------
function parseFrontMatter(src) {
  const m = src.match(/^---\n([\s\S]*?)\n---\n?/);
  const fm = {};
  if (m) for (const line of m[1].split('\n')) { const i = line.indexOf(':'); if (i > 0) fm[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^"|"$/g, ''); }
  return { fm, body: m ? src.slice(m[0].length) : src };
}
function inline(s, liveIds) {
  return esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*(?!\s)(.+?)\*/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, t, u) => `<a href="${u}"${/^https?:/.test(u) ? ' rel="noopener" target="_blank"' : ''}>${t}</a>`);
}
function renderMarkdown(md, ctx) {
  const out = []; const faq = [];
  const blocks = md.replace(/\r/g, '').split(/\n{2,}/);
  let inFaq = false;
  for (let b of blocks) {
    b = b.trim(); if (!b) continue;
    let m;
    if ((m = b.match(/^\{\{go:([a-z0-9-]+)\|([^}]+)\}\}$/))) { out.push(`<p class="rgv-cta">${cta(m[1], `guide-${ctx.slug}`, ctx.slug, m[2])}</p>`); continue; }
    if ((m = b.match(/^\{\{video:(v\d+)(?:@(\d+))?\}\}$/))) {
      const v = videos.find(x => x.id === m[1]);
      const st = v && ctx.statusById[v.id];
      if (v && st && st.published) out.push(`<div class="rgv-soon"><strong>▶ Watch:</strong> <a href="/videos/${v.slug}">${esc(v.seo.h1)}</a></div>`);
      continue;
    }
    if (/^## /.test(b)) { inFaq = /^## FAQ/i.test(b); out.push(`<h2>${inline(b.slice(3), ctx)}</h2>`); continue; }
    if (/^### /.test(b)) {
      const [h, ...rest] = b.split('\n');
      const q = h.slice(4).trim(); const a = rest.join(' ').trim();
      if (inFaq && a) { faq.push({ q, a: a.replace(/\*\*/g, '') }); out.push(`<details><summary>${inline(q, ctx)}</summary><p>${inline(a, ctx)}</p></details>`); }
      else { out.push(`<h3>${inline(q, ctx)}</h3>`); if (a) out.push(`<p>${inline(a, ctx)}</p>`); }
      continue;
    }
    if (/^(- |\* )/.test(b)) { out.push(`<ul>${b.split('\n').map(l => `<li>${inline(l.replace(/^(- |\* )/, ''), ctx)}</li>`).join('')}</ul>`); continue; }
    if (/^\d+\. /.test(b)) { out.push(`<ol class="rgv-checklist">${b.split('\n').map(l => `<li>${inline(l.replace(/^\d+\.\s*/, ''), ctx)}</li>`).join('')}</ol>`); continue; }
    if (/^\|/.test(b)) {
      const rows = b.split('\n').filter(l => !/^\|\s*-/.test(l)).map(l => l.replace(/^\||\|$/g, '').split('|').map(c => c.trim()));
      out.push(`<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:.95rem"><thead><tr>${rows[0].map(c => `<th style="text-align:left;padding:.55rem .7rem;border-bottom:2px solid var(--border)">${inline(c, ctx)}</th>`).join('')}</tr></thead><tbody>${rows.slice(1).map(r => `<tr>${r.map(c => `<td style="padding:.55rem .7rem;border-bottom:1px solid var(--border);color:#d4d4d8">${inline(c, ctx)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    out.push(`<p>${inline(b.replace(/\n/g, ' '), ctx)}</p>`);
  }
  return { html: out.join('\n      '), faq };
}

// ---------- main ----------
const statusById = {};
for (const v of videos) statusById[v.id] = status(v);
const liveVideos = videos.filter(v => statusById[v.id].live);
const LIVE_SLUGS = new Set(liveVideos.map(v => v.slug));

console.log('\nVIDEO STATUS');
for (const v of videos) {
  const st = statusById[v.id];
  const ch = chaptersFor(v, st.parsed);
  console.log(`  ${v.id} ${st.live ? 'LIVE ' : 'DRAFT'} /videos/${v.slug}  ~${(ch.total / 60).toFixed(1)} min${ch.real ? ' (rendered)' : ' (est.)'}  verify-markers:${st.openVerify.length}  unverified-gear:${st.unverified.length}${st.missing.length ? '  MISSING GEAR: ' + st.missing.join(',') : ''}${st.brokenLinks.length ? '  BROKEN LINKS: ' + st.brokenLinks.join(',') : ''}`);
  st.missing.forEach(k => warn(`${v.id}: gear "${k}" not in youtube/gear.json`));
  st.brokenLinks.forEach(h => warn(`${v.id}: related link ${h} does not resolve (dropped from page)`));
}

// 1. companion pages + kits
for (const v of videos) {
  const st = statusById[v.id];
  write(`videos/${v.slug}.html`, renderVideoPage(v, st));
  const kitData = renderKit(v, st);
  write(`youtube/kits/${v.id}-${v.slug}.md`, kitData.md);
  write(`youtube/kits/${v.id}-${v.slug}.json`, JSON.stringify(buildKitJson(v, st, kitData), null, 2) + '\n');
}

// 2. hub
{
  const items = liveVideos.map(v => {
    const y = v.youtube || {};
    const img = y.id ? `https://i.ytimg.com/vi/${esc(y.id)}/mqdefault.jpg` : localVideoThumb(v);
    return `<a href="/videos/${v.slug}">${img ? `<img src="${esc(img)}" alt="${esc(v.seo.h1)}" loading="lazy" width="640" height="360">` : ''}<span>${esc(v.seo.h1)}</span></a>`;
  }).join('\n        ');
  const body = `
    <main class="rgv">
      <div class="rgv-crumbs"><a href="/">Home</a> › Videos</div>
      <h1>Guitar buying videos: what to skip, what to buy</h1>
      <p>Each video names the guitars that ask you to pay for a logo, a bundle or features you won't use — and the guitar to buy instead. Every pick is on the page below the video, with today's price one click away.</p>
      <p class="rgv-disclosure">As an Amazon Associate we earn from qualifying purchases.</p>
      ${items ? `<div class="rgv-hub">\n        ${items}\n      </div>` : `<div class="rgv-soon"><strong>The first videos premiere soon.</strong><p style="margin:.4rem 0 0"><a href="${esc(config.channelUrl)}?sub_confirmation=1" rel="noopener" target="_blank">Subscribe on YouTube</a> to catch them.</p></div>`}
    </main>`;
  write('videos/index.html', page({ title: 'Guitar Buying Videos: What to Skip, What to Buy | ReviewsGuitar', description: 'Video buying guides that name the guitars to skip and the one to buy instead — every pick linked, with today\'s price.', canonical: `${SITE}/videos`, robots: liveVideos.length ? undefined : 'noindex, follow', ogImage: `${SITE}/images/pinterest_acoustic_guitars.png`, ogType: 'website', css: CSS, body }));
}

// 3. blog posts
const postsDir = path.join(ROOT, 'youtube', 'posts');
const livePosts = [];
if (fs.existsSync(postsDir)) {
  for (const f of fs.readdirSync(postsDir).filter(x => x.endsWith('.md'))) {
    const { fm, body } = parseFrontMatter(fs.readFileSync(path.join(postsDir, f), 'utf8'));
    if (!fm.slug || !fm.title) { warn(`post ${f}: needs slug + title front matter`); continue; }
    const live = fm.status === 'published';
    const ctx = { slug: fm.slug, statusById };
    const { html, faq } = renderMarkdown(body, ctx);
    const canonical = `${SITE}/guides/${fm.slug}`;
    const links = [...body.matchAll(/\]\((\/[^)\s#]+)/g)].map(m => m[1]).filter(h => !h.startsWith('/videos/') && !h.startsWith('/go/') && !resolveRoute(h));
    links.forEach(h => warn(`post ${fm.slug}: link ${h} does not resolve`));
    const postImg = fm.image && fs.existsSync(path.join(ROOT, fm.image.replace(/^\/+/, ''))) ? fm.image : null;
    const postOgImg = postImg ? `${SITE}${postImg}` : `${SITE}/images/pinterest_acoustic_guitars.png`;
    const pbody = `
    <main class="rgv">
      <div class="rgv-crumbs"><a href="/">Home</a> › <a href="/collections/buying">Guides</a> › ${esc(fm.title)}</div>
      ${live ? '' : '<div class="rgv-draft"><b>DRAFT — not indexed.</b> Set <code>status: published</code> in the post front matter and rebuild.</div>'}
      <h1>${esc(fm.title)}</h1>
      <div class="author-byline"><span>By <a href="${esc(config.author.url)}">${esc(config.author.name)}</a></span><span>·</span><span>Updated ${esc(fm.updated || TODAY)}</span></div>
      <p class="rgv-disclosure">As an Amazon Associate we earn from qualifying purchases.</p>
      ${fm.short ? `<div class="geo-short-answer"><span class="geo-short-answer-label">⚡ Short answer</span><p>${esc(fm.short)}</p></div>` : ''}
      ${postImg ? `<figure class="rgv-hero-img"><img src="${esc(postImg)}" alt="${esc(fm.title)}" width="960" height="540" loading="eager"></figure>` : ''}
      <div class="rgv-faq">
      ${html}
      </div>
    </main>`;
    const schema = [
      { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Home', item: SITE + '/' }, { '@type': 'ListItem', position: 2, name: 'Guides', item: SITE + '/collections/buying' }, { '@type': 'ListItem', position: 3, name: fm.title, item: canonical }] },
      { '@context': 'https://schema.org', '@type': 'Article', headline: fm.title, description: fm.description, author: { '@type': 'Person', name: config.author.name, url: SITE + config.author.url }, publisher: { '@type': 'Organization', name: 'ReviewsGuitar.com', url: SITE }, datePublished: fm.published || fm.updated || TODAY, dateModified: fm.updated || TODAY, mainEntityOfPage: canonical, image: postOgImg },
      faq.length ? { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map(x => ({ '@type': 'Question', name: x.q, acceptedAnswer: { '@type': 'Answer', text: x.a } })) } : null
    ];
    const title = fm.title.length <= 52 ? `${fm.title} | ReviewsGuitar` : fm.title;
    write(`guides/${fm.slug}.html`, page({ title, description: fm.description || '', canonical, robots: live ? undefined : 'noindex, nofollow', ogImage: postOgImg, schema, css: CSS, body: pbody, scripts: CLICK_JS }));
    console.log(`  post ${live ? 'LIVE ' : 'DRAFT'} /guides/${fm.slug}`);
    if (live) livePosts.push({ slug: fm.slug, updated: fm.updated || TODAY });
  }
}

// 4. go.html catalog (gear items + aliases + legacy)
{
  const catalog = {};
  for (const [k, it] of Object.entries(gear.items)) {
    const t = amazonTarget(it); if (!t) continue;
    catalog[k] = t.url; for (const a of it.aliases || []) catalog[a] = t.url;
  }
  for (const [k, it] of Object.entries(gear.legacy)) { if (k.startsWith('_')) continue; const t = amazonTarget(it); if (t && !catalog[k]) catalog[k] = t.url; }
  const tags = config.amazonTags || {};
  const goHtml = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="robots" content="noindex, nofollow">
    <title>Opening Amazon… | ReviewsGuitar.com</title>
    <!-- GENERATED by tools/build_videos.js from youtube/gear.json — edit gear.json, not this file. -->
    <script async src="https://www.googletagmanager.com/gtag/js?id=${config.ga4}"></script>
    <script>window.dataLayer = window.dataLayer || []; function gtag(){dataLayer.push(arguments);} gtag('js', new Date()); gtag('config', '${config.ga4}');</script>
    <style>
        body { background:#06060a; color:#fafafa; font-family:Inter,-apple-system,BlinkMacSystemFont,sans-serif; display:flex; align-items:center; justify-content:center; min-height:100vh; margin:0; text-align:center; }
        .box { max-width:420px; padding:30px; background:#13131d; border:1px solid rgba(255,165,0,.25); border-radius:14px; }
        .spinner { width:38px; height:38px; border:4px solid rgba(255,165,0,.2); border-top-color:#ffa500; border-radius:50%; animation:spin .7s linear infinite; margin:0 auto 18px; }
        @keyframes spin { to { transform:rotate(360deg); } }
        h2 { font-size:1.15rem; margin:0 0 8px; } p { font-size:.9rem; color:#a1a1aa; margin:0 0 6px; } a { color:#ffa500; font-weight:600; text-decoration:none; } small { color:#71717a; font-size:.75rem; }
    </style>
</head>
<body>
    <div class="box">
        <div class="spinner"></div>
        <h2>Opening Amazon for today's price…</h2>
        <p><a id="manualLink" href="https://www.amazon.com/?tag=${tags.default}" rel="sponsored nofollow">Continue to Amazon</a> if nothing happens.</p>
        <small>As an Amazon Associate we earn from qualifying purchases.</small>
    </div>
    <script>
    (function () {
        var TAGS = ${JSON.stringify({ default: tags.default, youtube: tags.youtube || tags.default })};
        var CATALOG = ${JSON.stringify(catalog, null, 12).replace(/\n}$/, '\n        }')};
        var params = new URLSearchParams(location.search);
        var parts = location.pathname.split('/').filter(Boolean);
        var slug = (params.get('slug') || (parts[0] === 'go' && parts[1]) || '').toLowerCase().replace(/\\.html$/, '');
        var source = params.get('utm_source') || params.get('src') || (document.referrer.indexOf('youtube.com') >= 0 ? 'youtube' : 'site');
        var tag = TAGS[source] || TAGS['default'];
        var base = CATALOG[slug] || (slug ? 'https://www.amazon.com/s?k=' + encodeURIComponent(slug.replace(/-/g, ' ')) : 'https://www.amazon.com/');
        var target = base + (base.indexOf('?') < 0 ? '?' : '&') + 'tag=' + tag;
        document.getElementById('manualLink').href = target;
        var done = false;
        function go() { if (!done) { done = true; location.replace(target); } }
        if (typeof gtag === 'function') {
            gtag('event', 'affiliate_redirect', {
                product_slug: slug,
                link_type: CATALOG[slug] ? (CATALOG[slug].indexOf('/dp/') > 0 ? 'product' : 'search') : 'fallback_search',
                placement: params.get('pos') || params.get('utm_content') || '',
                video: params.get('v') || params.get('utm_campaign') || '',
                traffic_source: source,
                event_callback: go
            });
            setTimeout(go, 400);
        } else {
            setTimeout(go, 100);
        }
    })();
    </script>
</body>
</html>
`;
  write('go.html', goHtml);
  console.log(`\n  go.html: ${Object.keys(catalog).length} slugs (${Object.values(catalog).filter(u => u.includes('/dp/')).length} direct product links, rest precise searches)`);
}

// 5. vercel.json: /go/:slug rewrite in the same extensionless form as every other rewrite
{
  const vp = path.join(ROOT, 'vercel.json');
  const vj = JSON.parse(fs.readFileSync(vp, 'utf8'));
  let changed = false;
  vj.redirects = (vj.redirects || []).filter(r => { const keep = !r.source.startsWith('/go/'); if (!keep) changed = true; return keep; });
  const rw = (vj.rewrites || []).find(r => r.source === '/go/:slug');
  if (!rw) { vj.rewrites.unshift({ source: '/go/:slug', destination: '/go?slug=:slug' }); changed = true; }
  else if (rw.destination !== '/go?slug=:slug') { rw.destination = '/go?slug=:slug'; changed = true; }
  if (changed && !CHECK) fs.writeFileSync(vp, JSON.stringify(vj, null, 2) + '\n');
}

// 6. sitemaps + robots
{
  const urls = [];
  if (liveVideos.length) urls.push({ loc: `${SITE}/videos`, lastmod: TODAY });
  for (const v of liveVideos) {
    const y = v.youtube || {};
    let vid = '';
    if (y.id) vid = `
    <video:video>
      <video:thumbnail_loc>https://i.ytimg.com/vi/${esc(y.id)}/maxresdefault.jpg</video:thumbnail_loc>
      <video:title>${esc(y.title)}</video:title>
      <video:description>${esc(v.seo.metaDescription)}</video:description>
      <video:player_loc>https://www.youtube.com/embed/${esc(y.id)}</video:player_loc>${y.durationSeconds ? `\n      <video:duration>${Math.round(y.durationSeconds)}</video:duration>` : ''}${y.publishDate ? `\n      <video:publication_date>${esc(y.publishDate)}</video:publication_date>` : ''}
    </video:video>`;
    urls.push({ loc: `${SITE}/videos/${v.slug}`, lastmod: v.updated || TODAY, vid });
  }
  for (const p of livePosts) urls.push({ loc: `${SITE}/guides/${p.slug}`, lastmod: p.updated });
  write('sitemap-videos.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">
${urls.map(u => `  <url>\n    <loc>${u.loc}</loc>\n    <lastmod>${u.lastmod}</lastmod>${u.vid || ''}\n  </url>`).join('\n')}
</urlset>
`);
  // keep the main sitemap in sync: add live URLs, remove ours that are no longer live
  const smp = path.join(ROOT, 'sitemap.xml');
  let sm = fs.readFileSync(smp, 'utf8');
  const ours = new Set(urls.map(u => u.loc));
  sm = sm.replace(/\s*<url>\s*<loc>(https:\/\/reviewsguitar\.com\/(?:videos(?:\/[^<]*)?|guides\/[^<\/]+))<\/loc>[\s\S]*?<\/url>/g, (m, loc) => ours.has(loc) || loc.includes('/guides/recording/') ? m : '');
  for (const u of urls) if (!sm.includes(`<loc>${u.loc}</loc>`)) sm = sm.replace('</urlset>', `  <url>\n    <loc>${u.loc}</loc>\n    <lastmod>${u.lastmod}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>\n  </url>\n</urlset>`);
  write('sitemap.xml', sm);
  const rp = path.join(ROOT, 'robots.txt');
  let robots = fs.readFileSync(rp, 'utf8');
  if (!robots.includes('sitemap-videos.xml')) { robots = robots.replace(/\s*$/, '\n') + `Sitemap: ${SITE}/sitemap-videos.xml\n`; write('robots.txt', robots); }
  console.log(`  sitemap-videos.xml: ${urls.length} live URLs`);
}

// 7. "Watch the video" blocks on related money pages (published videos only; removed again if a video is unpublished)
for (const v of videos) {
  const st = statusById[v.id];
  const y = v.youtube || {};
  const block = st.published ? `<div class="rg-video-callout" style="display:flex;gap:1rem;align-items:center;background:#141414;border:1px solid #333;border-left:4px solid #e60023;border-radius:10px;padding:1rem 1.2rem;margin-top:2rem;">
    ${y.id ? `<a href="/videos/${v.slug}" style="flex:0 0 auto"><img src="https://i.ytimg.com/vi/${esc(y.id)}/mqdefault.jpg" width="160" height="90" alt="" loading="lazy" style="border-radius:6px;display:block"></a>` : ''}
    <div><div style="font-size:.72rem;letter-spacing:1px;color:#e60023;font-weight:800;text-transform:uppercase;">▶ Watch before you buy</div>
    <a href="/videos/${v.slug}" style="color:#fff;font-weight:700;text-decoration:none;font-size:1.05rem;line-height:1.35;">${esc(v.seo.h1)}</a>
    <div style="color:#999;font-size:.88rem;margin-top:.2rem;">What to skip and what to buy instead — every pick linked.</div></div>
</div>` : null;
  for (const rel of v.crossLinkFrom || []) {
    const fp = path.join(ROOT, rel);
    if (!fs.existsSync(fp)) { warn(`${v.id}: crossLinkFrom ${rel} not found`); continue; }
    const html = fs.readFileSync(fp, 'utf8');
    const next = upsertBlock(html, `video-${v.id}`, block, /(?=<div class="product-stack">)|<\/h1>/);
    if (next === null) { warn(`${v.id}: no anchor for cross-link in ${rel}`); continue; }
    if (next !== html) { write(rel, next); console.log(`  cross-link ${st.published ? 'added to' : 'removed from'} ${rel}`); }
  }
}

// 8. optional: add "Videos" to the main nav of every page (run once when the first video is published)
if (NAV) {
  if (!liveVideos.some(v => statusById[v.id].published)) console.log('\n  --nav skipped: no published video yet (set youtube.id on a live video first).');
  else {
    let n = 0;
    const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) { if (!['node_modules', '.git', 'GSC', 'docs', 'templates', 'audit', 'tools', 'youtube', 'videos'].includes(e.name)) walk(path.join(d, e.name)); }
      else if (e.name.endsWith('.html')) {
        const fp = path.join(d, e.name); const h = fs.readFileSync(fp, 'utf8');
        if (h.includes('<ul class="nav-links">') && !h.includes('href="/videos"')) {
          const nh = h.replace(/(\n\s*)<li><a href="\/collections\/buying">Guides<\/a><\/li>/, '$1<li><a href="/videos">Videos</a></li>$1<li><a href="/collections/buying">Guides</a></li>');
          if (nh !== h) { if (!CHECK) fs.writeFileSync(fp, nh); n++; }
        }
      } } };
    walk(ROOT);
    console.log(`\n  --nav: added "Videos" to the main nav of ${n} pages`);
  }
}

if (problems.length) { console.log('\nWARNINGS'); for (const p of problems) console.log('  - ' + p); }
console.log(CHECK ? '\n(check only — nothing written)' : '\nDone. Next: node validate_routes.js');
