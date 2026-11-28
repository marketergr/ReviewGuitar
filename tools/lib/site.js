// Shared helpers for the YouTube -> site -> Amazon tooling (no dependencies).
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const readJSON = p => JSON.parse(fs.readFileSync(path.isAbsolute(p) ? p : path.join(ROOT, p), 'utf8'));
const config = readJSON('youtube/config.json');

const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const slugify = s => String(s).toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// ---------- gear / affiliate ----------
function loadGear() {
  const g = readJSON('youtube/gear.json');
  const items = g.items || {};
  const aliasOf = {};
  for (const [k, v] of Object.entries(items)) for (const a of v.aliases || []) aliasOf[a] = k;
  return { items, legacy: g.legacy || {}, aliasOf };
}

// Where a /go/<slug> link should land on Amazon (without tag; tag is chosen at click time in go.html)
function amazonTarget(entry) {
  if (!entry) return null;
  const a = entry.amazon || entry;
  if (a.asin && (a.asinChecked || !entry.amazon)) return { kind: 'dp', url: `https://www.amazon.com/dp/${a.asin}` };
  if (a.search) return { kind: 'search', url: `https://www.amazon.com/s?k=${encodeURIComponent(a.search).replace(/%20/g, '+')}` };
  return null;
}

// On-site link to the redirector. No UTMs on internal links (they would restart GA4 sessions);
// placement + video travel as plain params that go.html records on the click event.
function goHref(slug, pos, vid) {
  const q = new URLSearchParams();
  if (pos) q.set('pos', pos);
  if (vid) q.set('v', vid);
  const qs = q.toString();
  return `/go/${slug}${qs ? '?' + qs : ''}`;
}

// Off-site (YouTube description / pinned comment) link with UTM attribution.
function utmUrl(pathname, { campaign, medium, content }) {
  const q = new URLSearchParams({ utm_source: 'youtube', utm_medium: medium, utm_campaign: campaign });
  if (content) q.set('utm_content', content);
  return `${config.site}${pathname}${pathname.includes('?') ? '&' : '?'}${q.toString()}`;
}

// ---------- route resolution (mirrors Vercel: redirects -> files (cleanUrls) -> rewrites) ----------
let _vercel = null;
function vercel() { return _vercel || (_vercel = readJSON('vercel.json')); }
function routeRegex(source) {
  const e = source.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('^' + e.replace(/:(\w+)\*/g, '(?<$1>.*)').replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$');
}
function fileFor(p) {
  const clean = decodeURIComponent(p.replace(/^\//, '').replace(/\/$/, ''));
  const full = path.join(ROOT, clean);
  if (clean === '') return path.join(ROOT, 'index.html');
  if (fs.existsSync(full) && fs.statSync(full).isFile()) return full;
  if (fs.existsSync(full + '.html')) return full + '.html';
  if (fs.existsSync(path.join(full, 'index.html'))) return path.join(full, 'index.html');
  return null;
}
function resolveRoute(urlPath, depth = 0) {
  const p = (urlPath.split('#')[0].split('?')[0].replace(/\/$/, '')) || '/';
  if (depth > 6) return null;
  for (const r of vercel().redirects || []) {
    const m = p.match(routeRegex(r.source));
    if (m) {
      let d = r.destination; for (const [k, v] of Object.entries(m.groups || {})) d = d.replace(':' + k, v);
      return /^https?:/.test(d) ? d : resolveRoute(d, depth + 1);
    }
  }
  const f = fileFor(p); if (f) return f;
  for (const r of vercel().rewrites || []) {
    const m = p.match(routeRegex(r.source));
    if (m) { let d = r.destination; for (const [k, v] of Object.entries(m.groups || {})) d = d.replace(':' + k, v); return fileFor(d.split('?')[0]); }
  }
  return null;
}

// ---------- page shell (matches collections/* pages: header, nav, footer, style.min.css) ----------
const NAV = `
    <nav>
        <div class="mobile-menu-toggle">☰ Menu</div>
        <ul class="nav-links">
            <li><a href="/">Home</a></li>
            <li class="dropdown">
                <a href="/collections/acoustic">Acoustic</a>
                <div class="dropdown-content">
                    <a href="/collections/acoustic">All Acoustic Guitars</a>
                    <a href="/collections/acoustic/best-for-beginners">Best for Beginners</a>
                    <a href="/collections/acoustic/best-under-500">Best Under $500</a>
                    <a href="/collections/acoustic/premium-guide">Premium Guide</a>
                </div>
            </li>
            <li class="dropdown">
                <a href="/collections/electric">Electric</a>
                <div class="dropdown-content">
                    <a href="/collections/electric">All Electric Guitars</a>
                    <a href="/collections/electric/starters">Starter Kits</a>
                    <a href="/collections/electric/metal-guitars">Best for Metal</a>
                    <a href="/collections/electric/best-under-300">Best Under $300</a>
                    <a href="/collections/electric/best-under-1000">Best Under $1000</a>
                </div>
            </li>
            <li class="dropdown">
                <a href="/collections/accessories">Gear</a>
                <div class="dropdown-content">
                    <a href="/collections/accessories">All Gear</a>
                    <a href="/collections/accessories/strings">Strings</a>
                    <a href="/collections/accessories/pedals">Pedals</a>
                    <a href="/collections/accessories/amps">Amps</a>
                </div>
            </li>
            <li class="dropdown">
                <a href="/collections/learning">Education</a>
                <div class="dropdown-content">
                    <a href="/collections/learning">All Education</a>
                    <a href="/collections/learning/apps">Learning Apps</a>
                    <a href="/collections/learning/courses">Video Courses</a>
                    <a href="/collections/learning/tips">Guitar Tips</a>
                </div>
            </li>
            <li><a href="/videos">Videos</a></li>
            <li><a href="/collections/buying">Guides</a></li>
        </ul>
    </nav>`;

const FOOTER = `
    <footer class="footer-hub">
        <div class="footer-content">
            <div class="footer-brand">
                <h2>REVIEWSGUITAR.COM</h2>
                <p>Independent guitar buying research: spec sheets, street prices and owner reviews, so you can buy once and buy right.</p>
            </div>
            <div class="footer-column">
                <h3>Collections</h3>
                <ul class="footer-links">
                    <li><a href="/collections/acoustic">Acoustic Guitars</a></li>
                    <li><a href="/collections/electric">Electric Guitars</a></li>
                    <li><a href="/collections/accessories">Essential Gear</a></li>
                    <li><a href="/videos">Video Guides</a></li>
                </ul>
            </div>
            <div class="footer-column">
                <h3>Our Brand</h3>
                <ul class="footer-links">
                    <li><a href="/about">About Us</a></li>
                    <li><a href="${config.channelUrl}" rel="noopener" target="_blank">YouTube Channel</a></li>
                    <li><a href="/sitemap.xml">Sitemap</a></li>
                </ul>
            </div>
            <div class="footer-column">
                <h3>Legal</h3>
                <ul class="footer-links">
                    <li><a href="/privacy">Privacy Policy</a></li>
                    <li><a href="/terms">Terms &amp; Conditions</a></li>
                    <li><a href="/contact">Contact Us</a></li>
                </ul>
            </div>
        </div>
        <div class="footer-bottom">
            <p>&copy; ${new Date().getFullYear()} ReviewsGuitar.com. As an Amazon Associate we earn from qualifying purchases.</p>
        </div>
    </footer>`;

function page({ title, description, canonical, robots, ogImage, ogType = 'article', schema = [], css = '', body, scripts = '' }) {
  const ld = schema.filter(Boolean).map(s => `    <script type="application/ld+json">\n${JSON.stringify(s, null, 2)}\n    </script>`).join('\n');
  return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(description)}">
    <meta name="author" content="${esc(config.author.name)}">
    <meta name="robots" content="${esc(robots || 'index, follow, max-image-preview:large')}">
    <link rel="canonical" href="${esc(canonical)}">
    <meta property="og:type" content="${esc(ogType)}">
    <meta property="og:title" content="${esc(title)}">
    <meta property="og:description" content="${esc(description)}">
    <meta property="og:image" content="${esc(ogImage)}">
    <meta property="og:url" content="${esc(canonical)}">
    <meta property="og:site_name" content="ReviewsGuitar.com">
    <meta name="twitter:card" content="summary_large_image">
    <link rel="icon" type="image/png" href="/images/favicon.png">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@600;700;800&family=Inter:wght@400;600;700&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="/css/style.min.css">
${ld}
    <style>${css}</style>
    <!-- Google tag (gtag.js) -->
    <script async src="https://www.googletagmanager.com/gtag/js?id=${config.ga4}"></script>
    <script>
      window.dataLayer = window.dataLayer || [];
      function gtag(){dataLayer.push(arguments);}
      gtag('js', new Date());
      gtag('config', '${config.ga4}');
    </script>
</head>
<body>
    <header>
        <div class="site-logo"><a href="/">ReviewsGuitar.com</a></div>
        <p>GUITAR BUYING GUIDES · WHAT TO SKIP AND WHAT TO BUY</p>
    </header>${NAV}
${body}
${FOOTER}
    <script src="/js/nav.min.js"></script>
    <script src="/js/tracker.js" defer></script>
${scripts}
</body>
</html>
`;
}

// Replace (or insert) a marked block inside an existing HTML file. Idempotent.
function upsertBlock(html, id, block, anchorRegex) {
  const start = `<!-- rg-block:${id} -->`, end = `<!-- /rg-block:${id} -->`;
  const re = new RegExp(`\\s*${start.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s\\S]*?${end.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
  if (re.test(html)) return block ? html.replace(re, `\n${start}\n${block}\n${end}`) : html.replace(re, '');
  if (!block) return html;
  const m = html.match(anchorRegex);
  if (!m) return null;
  const i = m.index + m[0].length;
  return html.slice(0, i) + `\n${start}\n${block}\n${end}` + html.slice(i);
}

module.exports = { ROOT, config, readJSON, esc, slugify, loadGear, amazonTarget, goHref, utmUrl, resolveRoute, page, upsertBlock };
