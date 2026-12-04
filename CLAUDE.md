# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

> **Persistent Project Brain:** Read [BRAIN.md](BRAIN.md) first for `E:` drive temp/render rules (low `C:` disk space), video tracker IDs, pipeline gotchas, and repo guardrails.

## Project Overview

ReviewGuitar is a **programmatic SEO affiliate marketing website** for guitar reviews and buying guides, deployed at https://reviewsguitar.com. It is a **static HTML site** hosted on Vercel with clean URL routing via rewrites.

## Generation Commands

There is **no package.json** — scripts use only Node.js built-ins and are run directly:

```bash
node generate_seo.js          # Regenerate 84 SEO landing pages (long-tail keywords)
node generate_pages.js        # Regenerate collection/product pages
node generate_comparisons.js  # Regenerate 223+ product comparison pages
node generate_sitemap.js      # Regenerate sitemap.xml
node generate_nav.js          # Regenerate navigation.html
node generate_redirects.js    # Regenerate redirect rules
node minify.js                # Minify CSS → css/style.min.css
node validate_routes.js       # Validate vercel.json routes point to real files
```

Run `validate_routes.js` after any routing changes or page additions.

## Architecture

### Content Model

Pages are generated from JSON data files, not written by hand:

- **`products.json`** — product catalog (~100 items with ASINs, prices, ratings, Amazon affiliate links)
- **`site-structure.json`** — 5 silos (acoustic, electric, accessories, learning, buying), categories, and keywords
- **`content_cache.json`** — AI-generated deep content blocks (204 KB); cached to avoid regeneration
- **`macro_content_cache.json`** — Homepage, silo, and cluster intro copy
- **`navigation.json`** — Nav structure consumed by `generate_nav.js`

### URL Routing (Two Layers)

1. **Vercel rewrites** (`vercel.json`): 95+ rules map clean URLs to physical HTML files
   - `/best/{keyword}` → `/pages/acoustic_beginner_*.html`
   - `/vs/{comparison}` → `/collections/acoustic/*.html`
   - `/reviews/{product}` → `/collections/{silo}/*.html`

2. **Apache redirects** (`.htaccess`): 301s from legacy `/silos/` paths to `/collections/`

When adding new pages, a new rewrite rule in `vercel.json` is required. Always run `validate_routes.js` after.

### Page Types

| Path | Content |
|------|---------|
| `index.html` | Homepage |
| `collections/{silo}/index.html` | Silo hub pages |
| `collections/{silo}/{product}.html` | Individual product reviews |
| `pages/{silo}_{category}_{keyword}.html` | SEO landing pages (84 total) |

### Design System

- Dark theme: background `#050505`, primary accent `#ffb700` (amber/gold), text `#f5f5f5`
- Fonts: Montserrat (display/headings), Inter (body)
- Responsive with mobile-first media queries
- Much styling is inline via `style=""` attributes within generated HTML

### SEO & Affiliate Patterns

- Every page includes JSON-LD Product schema with `AggregateRating`
- All Amazon links must use the Associates tag and include an FTC affiliate disclosure
- Meta titles ≤ 70 chars, meta descriptions ≤ 160 chars
- Internal linking connects pages within the same silo

## YouTube → site → Amazon system (since Nov 2026)

- Strategy: `youtube/STRATEGY.md`. Step-by-step playbook: `youtube/WORKFLOW.md`. The older `youtube_*.md` files are superseded.
- `node tools/build_videos.js` builds the video companion pages (`videos/*.html` → `/videos/<slug>`), guides (`guides/<slug>.html`), `go.html`, `sitemap-videos.xml`, and upload kits (`youtube/kits/`) from `youtube/config.json`, `youtube/gear.json`, `youtube/videos/*.json`, and `youtube/posts/*.md`. Pages stay `noindex` drafts until the video's facts are verified.
- `go.html` (the `/go/<slug>` → Amazon redirector) is GENERATED from `youtube/gear.json`. Never hand-edit it.
- `node tools/script_to_scenes.js <id>` converts a script into the Remotion pipeline's `scenes.json`. It refuses while `[VERIFY]` markers remain, any product is unverified in `gear.json`, or the video's `factCheck.status` isn't `"verified"` (`"needs-approval"` means the facts are checked but the owner hasn't approved swapped picks).
- Video states: **draft** (noindex) → **live** (fact-checked: indexable, in sitemaps, listed on `/videos`) → **published** (`youtube.id` set: embed, VideoObject, "Watch before you buy" callouts on money pages, `--nav` menu item).
- `node tools/audit_amazon_links.js` checks every Amazon `/dp/` link against the live product title. `--fix` applies only the pairs approved in `tools/amazon_link_fixes.json`.
- **Do not run the legacy generators** (`generate_bofu_pages.js`, `generate_pages.js`, `generate_seo.js`, `generate_comparisons.js`, `generate_sitemap.js`). The HTML has been edited in place by many later commits, and those scripts would overwrite it.
- YouTube-only gear belongs in `youtube/gear.json`, not `products.json`.

## Key Existing Documentation

- `IMPLEMENTATION_SUMMARY.md` — details on all 6 SEO capabilities
- `DEPLOYMENT_CHECKLIST.md` — pre-launch checklist
- `GSC/` — Google Search Console exports (performance data, critical issues)
