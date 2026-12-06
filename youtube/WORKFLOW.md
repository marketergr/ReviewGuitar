# Workflow: one video → companion page → upload → Amazon sales

Strategy and reasoning: [STRATEGY.md](STRATEGY.md). Everything runs from the repo root (`ReviewGuitar/`) with plain `node`, no installs.

```
topic → script (.md) → FACT-CHECK GATE → scenes.json → pipeline render → build page + kit → deploy → upload → paste video ID → rebuild → deploy
```

---

## 0. One-time setup

1. **Deploy what's waiting.** The 16 Nov commit (`go.html`, the `/go/` click tracker, `js/tracker.js`, quiz changes) was never pushed. The live site is still the version before it. Commit today's work, then `git push`.
2. **Check after deploy:**
   - `https://reviewsguitar.com/go/yamaha-fg800` should open an Amazon page titled "YAMAHA FG800J…" (today the old link opens the FG830).
   - `https://reviewsguitar.com/youtube/STRATEGY.md` and `/products.json` should return **404**. `.vercelignore` now keeps internal files off the public site; until this deploy, the strategy docs, GSC exports and scripts are publicly readable.
3. **Amazon Associates Central:**
   - **Register the channel:** Account settings → *Website and mobile app list* → add `https://www.youtube.com/@reviewsguitars`.
   - **Add a YouTube tracking ID:** Account → *Manage tracking IDs* → create e.g. `reviewsguitar-yt-20`. Paste it into `youtube/config.json` → `amazonTags.youtube`, run `node tools/build_videos.js`, deploy. From then on Amazon's own reports split YouTube sales from site sales.
4. **GA4** (property G-77XFW0G925):
   - **Key events:** mark `affiliate_redirect` (every `/go/` click) and `affiliate_click` (direct Amazon links) as key events.
   - **Custom dimensions:** add event-scoped dimensions `product_slug`, `placement`, `video`, `traffic_source` and `link_type`.
5. **YouTube Studio:** check that the channel description says **ReviewsGuitar.com**, not GuitarReviews.com; the old strategy doc flagged this. Add `reviewsguitar.com` as the channel's linked website.

---

## 1. Pick the topic (15 min)

- Take the next title from the roadmap in [STRATEGY.md](STRATEGY.md) §7.
- Copy `youtube/videos/v01-beginner-acoustics-never-buy.json` to `youtube/videos/vNN-<short-name>.json`.
- Set `id`, `pipelineId` (next free number in the pipeline's `My Channels/ReviewsGuitars`; v01 = 63, v02 = 64), `slug` (the search phrase, e.g. `squier-guitars-to-avoid`), `script`, `campaign`, and `status: "scripting"`.
- Add every guitar you'll mention to `youtube/gear.json → items` (copy an existing item). The key becomes its `/go/` link, e.g. `/go/yamaha-fs800`.

## 2. Write the script (`youtube/scripts/vNN-*.md`)

- **Structure:** `## HOOK` → `## THE NEVER-BUY LIST` with `### Number five: the <Model>` entries → `## THE WORTH-YOUR-MONEY LIST` → `## RECAP + CHECKLIST` → `## CTA` → `## DESCRIPTION` / `## FACT-CHECK LIST` (not voiced). Copy v01 for the exact format.
- **Production notes:** `[B-roll: …]` above a paragraph tells the image generator what to show. `[Card: …]`, `[music sting]` and `[pause]` are notes and are never voiced.
- **Mark every claim:** put `[VERIFY: what to check]` on each spec, price and owner-review pattern. Never invent a quote; owner complaints must be patterns you actually read (20+ reviews per guitar).
- **Length:** aim for **2,000–3,000 spoken words** (12–20 minutes at 150 words per minute). After its fact-check, v01 is 1,669 words (~12 min); v02 is 2,485 words (~18 min).
- **Pronunciation:** write model names the way the voice should say them, e.g. "L L six A-R-E", not "LL6 ARE" (which could come out as the word "are").

## 3. Fact-check — the gate (nothing is voiced or published before this)

```
node tools/script_to_scenes.js vNN        # prints "BLOCKED" + writes youtube/build/vNN/verify-report.md
```

Work through `verify-report.md`:

1. **Specs:** check the maker's current spec page for top, back and sides, body, and scale. Fix the script sentence, then delete its `[VERIFY]` marker.
2. **Price:** check one live US store listing (Sweetwater, Guitar Center or Amazon) on the day, and round it ("around $200").
3. **Record it in `youtube/gear.json`** for each product: `specs`, `price.label`, `price.checked: "YYYY-MM-DD"`, and `verify: { "status": "verified", "checked": "YYYY-MM-DD", "sources": ["<maker URL>", "<store URL>"] }`.
4. **Amazon link:** search amazon.com, open the exact model, and confirm the listing title matches. Then set `amazon.asin` + `amazon.asinChecked: "YYYY-MM-DD"`. Unsure? Leave `asin: null`; the `/go/` link falls back to a precise Amazon search, which still earns commission.
5. **If a check overturns a pick, swap the guitar.** Don't soften the claim. The v02 script has an alternates list.
6. When the report is empty, set `"factCheck": { "status": "verified", "by": "George", "date": "YYYY-MM-DD" }` in the video file. If someone else did the research, or picks were swapped, they set `"status": "needs-approval"` with the swaps listed in `notes`. That keeps the page a draft and the converter blocked until the channel owner changes it to `"verified"`.

The converter refuses until three things are true: no `[VERIFY]` markers remain, every product the video uses is `verified` in `gear.json`, and `factCheck.status` is `"verified"`. Whatever is still open goes into `youtube/build/vNN/verify-report.md`.

**Status (28 Nov 2026):**
- **v01** and **v02** are both fact-checked, and their `scenes.json` files are in the pipeline folder (video-63 and video-64), ready to render.
- v02's three swapped picks were approved by George on 28 Nov: worst #3 Taylor 110e → Yamaha SLG200S, worst #4 Acoustasonic → Martin D-X2E (moved to #6), and best #2 Seagull Maritime SWS → Guild D-120. The reasons are in the log at the end of the v02 script.

## 4. Produce the video (existing Remotion pipeline)

```
node tools/script_to_scenes.js vNN
cd "C:\ai playground\youtube-automation-funnel-package\youtube-automation-funnel-package"
node pipeline.js --channel ReviewsGuitars --video <pipelineId> --action all
```

- **What the converter writes:** `scenes.json` and `VIDEO.md` into `My Channels/ReviewsGuitars/video-<pipelineId>-<slug>/`.
  - Scenes run about 7–18 seconds, so the picture changes often.
  - Image prompts come from the `[B-roll]` notes and always ask for unbranded guitars.
  - Captions show "#5 SKIP: Model — spec" on the first shot of each entry.
- **What the pipeline does:** voices each scene with ElevenLabs, generates images with OpenAI, patches the real durations, and renders `out/reviewsguitars_video_<pipelineId>.mp4`.
- **Watch it end to end.** Listen for mispronounced model names and look for fake logos or warped headstocks in images. To redo one image, delete its PNG under `public/scenes/reviewsguitars/video-<id>/` and run `--action generate` again (existing assets are skipped).
- **Thumbnail (automated high-CTR pipeline):**
  - `script_to_scenes.js` writes `thumbnail-spec.json` (`layout`: `comparison` | `warning` | `split`, bold `headline`, optional red `kicker`, price pills, and directional arrow).
  - `pipeline.js` generates the clean studio photo `thumbnail-raw.png` (enforcing large close-up framing + clean dark negative space + zero AI text/logos) and **automatically renders `thumbnail-final.jpg` (`1280×720`)** via Remotion's `EditorialThumbnail` still with huge thick-stroked display letters, high-contrast scrims, price pills, and VS/arrow hooks.
  - To iterate on thumbnail copy or layout in ~4 seconds without re-rendering video: edit `thumbnail-spec.json` and run `node pipeline.js --channel ReviewsGuitars --video <pipelineId> --action thumbnail`.
  - **High-CTR rules:** 2–4 words max in huge bold caps (readable at 160px phone width), 1 clear visual tension point (price gap, `WORST / BEST`, or `AVOID THEM!`), dark gradient scrim behind all letters, zero fake brand logos, zero cluttered paragraphs.

## 5. Build the page and upload kit, then deploy before uploading

```
node tools/build_videos.js
node validate_routes.js
git add -A && git commit -m "video vNN: <title>" && git push
```

- **The build reads the real scene durations,** so the chapters in the kit and on the page match the render.
- **A fully verified video's page goes live:** indexable, in `sitemap-videos.xml`, linked from `/videos`. Otherwise it stays a `noindex` draft with a red banner.
- **Deploy before uploading,** so every description link works the minute the video is public.

## 6. Upload (Automated via `tools/yt_studio.py` or manual)

`node tools/build_videos.js` exports both `youtube/kits/vNN-<slug>.md` and `youtube/kits/vNN-<slug>.json`. With Brave/Chrome open on CDP port `9222` and signed into `@reviewsguitars`:

- **Upload & schedule:** `python -u tools/yt_studio.py upload vNN --schedule "Dec 10, 2026" --time "5:00 PM"` (or `--public` / `--unlisted`)
  - Uploads the MP4 from `E:\reviewsguitar-pipeline\out\`, sets title, description, custom thumbnail (`images/videos/vNN-thumb.jpg`), format playlist, tags, End Screen (`1 video, 1 playlist, 1 subscribe`), posts & pins the comment (preserving schedule), writes `youtube.id` into `youtube/videos/vNN-*.json`, and runs `node tools/build_videos.js` + `node validate_routes.js`.
- **Channel setup (profile, 5 links, email, 3 playlists, Home tab):** `python -u tools/yt_studio.py setup-channel`
- **Sync / audit existing videos:** `python -u tools/yt_studio.py sync vNN --playlist --endscreen --pin` · `python -u tools/yt_studio.py audit`
- **Manual fallback:** Open `youtube/kits/vNN-<slug>.md` and paste Title, Description, Tags, Thumbnail, Cards/End screen, and Pinned comment.

## 7. Same day, after it's public

1. In `youtube/videos/vNN-*.json`, set `youtube.id` (the part after `watch?v=`), `publishDate`, `durationSeconds`, and `status: "published"`.
2. Run `node tools/build_videos.js`. This:
   - embeds the video and adds VideoObject + chapter "key moments";
   - adds "Watch before you buy" callouts to the money pages in `crossLinkFrom`;
   - updates the sitemaps.
3. **First published video only:** run `node tools/build_videos.js --nav` to add "Videos" to the main menu on every page. The script does nothing until a live video has a `youtube.id`.
4. Push. In Search Console, request indexing for `/videos/<slug>`.
5. Click every `/go/` link in the live description once. Each should land on the right Amazon product.

## 8. Supporting guide (every 2 weeks)

- **Write it:** copy `youtube/posts/solid-top-vs-laminate.md` to `youtube/posts/<topic>.md` and edit the front matter (`slug`, `title` ≤ 60 chars, `description` ≤ 160 chars, `short`, `status`).
- **Shortcodes:** `{{go:yamaha-fg800|Check the Yamaha FG800's price on Amazon}}` makes a button. `{{video:v01}}` makes a watch card, shown only once that video is published (live and with a `youtube.id`).
- **FAQ schema:** a `## FAQ` section with `### Question` + answer paragraphs becomes FAQPage schema automatically.
- **Build:** run `node tools/build_videos.js`. The guide is published at `/guides/<slug>` and added to the sitemaps when `status: published`.
- **Next topics:** what HPL is · what a guitar setup costs · whether you need a pickup · dreadnought vs concert size · how to read a guitar spec sheet.

## 9. Weekly review (Mondays, 30 min)

| Where | Look at | Act on |
|---|---|---|
| YouTube Studio | Views, average view duration, CTR, traffic source (Search vs Browse) | Low CTR → new thumbnail or title test. Drop in the first 30 s → rewrite the hook pattern |
| GA4 → Events | `affiliate_redirect` by `video`, `placement`, `product_slug`; sessions by `utm_campaign` | Which video and which link position sends people to Amazon |
| Amazon Associates | Orders and earnings by tracking ID; *Items ordered* | Products people buy that we don't feature → next list topics |
| Monthly | `node tools/audit_amazon_links.js` | Dead or wrong links → approve the pair in `tools/amazon_link_fixes.json` → run with `--fix` |

## Commands

| Command | What it does |
|---|---|
| `node tools/build_videos.js --check` | Status of every video (draft/live, open fact-checks), writes nothing |
| `node tools/build_videos.js` | Builds companion pages, hub, guides, `go.html`, sitemaps, `.md` + `.json` kits, money-page callouts |
| `node tools/build_videos.js --nav` | Adds "Videos" to every page's menu (once, after the first live video) |
| `node tools/script_to_scenes.js vNN [--draft] [--force]` | Script → `scenes.json` for the pipeline (blocked while `[VERIFY]` remains, a product is unverified, or `factCheck.status` isn't `verified`) |
| `python -u tools/yt_studio.py upload vNN [--schedule ... --time ... \| --public]` | Automated YouTube Studio upload, schedule, thumbnail, playlist, End Screen, pinned comment, and site rebuild |
| `python -u tools/yt_studio.py audit` | Read-only live audit of `@reviewsguitars` profile, playlists, and videos |
| `node tools/audit_amazon_links.js [--fix]` | Checks every Amazon link against the live product title; `--fix` applies approved pairs |
| `node validate_routes.js` | Every `vercel.json` rewrite points at a real file |

## Files

| Path | What it is |
|---|---|
| `youtube/STRATEGY.md` · `youtube/WORKFLOW.md` | Strategy and this playbook |
| `youtube/config.json` | Site, channel, GA4 ID, Amazon tags, pipeline path |
| `youtube/gear.json` | Every product a video mentions: specs, price, verification, Amazon link. **The only place to edit `/go/` links** |
| `youtube/videos/vNN-*.json` | One video: titles, picks and pairings, page copy, FAQ, YouTube ID |
| `youtube/scripts/vNN-*.md` | Narration scripts |
| `youtube/posts/*.md` | Supporting guides |
| `youtube/kits/` · `youtube/build/` | Generated: upload kits, fact-check reports, draft scenes |
| `videos/` · `guides/<slug>.html` · `go.html` · `sitemap-videos.xml` | Generated site files. Don't hand-edit them; rebuild instead |
| `tools/` | The build scripts |

## Guardrails

- **Don't run the old generators** (`generate_bofu_pages.js`, `generate_pages.js`, `generate_seo.js`, `generate_comparisons.js`, `generate_sitemap.js`). The live HTML has months of in-place edits they would overwrite: bylines, short answers, layout fixes, tracker tags.
- **Don't add YouTube-only gear to `products.json`.** It feeds the comparison generator; use `youtube/gear.json`.
- **No UTM parameters on links inside the site.** They restart GA4 sessions and wipe the YouTube attribution. On-site buttons use `?pos=…&v=…`, which `go.html` records.
- **Don't hand-edit `go.html`.** It's regenerated from `gear.json` on every build.

## Resolved (3 Dec 2026): the site's testing claims

Cleaned site-wide across 455 HTML files, templates, and core trust pages (`about.html`, `contact.html`, `terms.html`) via `tools/cleanup_testing_claims.js`. Legacy "We test, we play, we review", "hands-on", "bench-test", "lab-tested", and "10+ HOURS TESTED" claims were replaced with honest positioning (*manufacturer spec sheets, live street prices, and owner reviews*).
