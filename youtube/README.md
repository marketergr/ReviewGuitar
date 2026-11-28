# youtube/ — the YouTube → reviewsguitar.com → Amazon system

- **[STRATEGY.md](STRATEGY.md)**: what we make and why: formats, stop list, roadmap, compliance, decision rules.
- **[WORKFLOW.md](WORKFLOW.md)**: how to make each video step by step, from topic to fact-check, render, page, upload and weekly review.

Data you edit: `config.json`, `gear.json` (products and `/go/` links), `videos/*.json` (one per video), `scripts/*.md` (narration), `posts/*.md` (guides).
Generated (don't edit by hand): `kits/` (upload kits), `build/` (fact-check reports, draft scenes), and on the site `videos/`, `guides/<slug>.html`, `go.html`, `sitemap-videos.xml`.

```
node tools/build_videos.js --check     # where every video stands
node tools/script_to_scenes.js v01     # fact-check gate → scenes.json for the pipeline
node tools/build_videos.js             # build pages, kits, go.html, sitemaps
node tools/audit_amazon_links.js       # monthly link integrity check
```
