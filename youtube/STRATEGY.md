# ReviewsGuitar — YouTube + Site Strategy (realigned 27 Nov 2026)

**This document replaces** `youtube_strategy.md`, `youtube_longtail_strategy.md`, `youtube_vidcore_strategy.md`, `youtube_scripts.md`, `youtube_landing_page_links.md` and `YOUTUBE_UPLOAD_MANIFEST.md`. Those files describe the old 1–3 minute format and are kept for history only. The source decision log is `youtube-strategy-log/youtube-strategy-log.txt`. How to execute it is in [WORKFLOW.md](WORKFLOW.md).

---

## 1. The strategy in one paragraph

Stop making 1–3 minute clips. Make **12–20 minute "warning + recommendation" videos** in the format that took Guitar Assembly from 0 to 1.15M views in six weeks: *"5 [gear] to NEVER buy (and 5 worth your money)"*. Every guitar named in a video is listed on a **companion page at reviewsguitar.com/videos/…**, which lists each guitar to skip next to the one to buy instead, with a "Check price" button for every buy pick. The same page also ranks in Google for "[gear] to avoid" searches. Guitar Assembly earns only ad money from its views. We earn ad money plus Amazon commission on every buy pick.

## 2. Why (the evidence)

| | Reviews Guitars (us) | Guitar Assembly |
|---|---|---|
| Videos / views | 42 videos, ~21.5K views (~510 per video), 18 subscribers | 11 videos, 1.15M views, 1.66K subscribers |
| Length | 0:51–3:32 | 18–22 minutes |
| Best format | Model-vs-model and "best under $X" (FG800 vs FG830 3.1K, Best Acoustic Under $1000 2.9K, Squier tiers 1.6K, Pacifica vs Squier 1.5K) | Worst-vs-best lists: 3 videos = 846K views |
| Links / revenue | Site + Amazon links in descriptions | **No links at all** — ads only |

Our best video is also our longest. We're in the right niche with the wrong length and format.

## 3. How a view becomes a sale

```
YouTube video ──(description link #1, UTM)──▶ /videos/<slug> companion page ──(Check price)──▶ /go/<slug> ──▶ Amazon (tag) ──▶ commission
Google search ─────────────────────────────▶ /videos/<slug> or /guides/<slug> ─────────────────▶ /go/<slug> ──▶ Amazon
Money pages (/best, /vs) ──("Watch before you buy" callout)──▶ companion page + video views
```

- **Where the description sends people:** the companion page first, then direct `/go/` links for each buy pick. Skip picks get no direct link. We don't send people to buy a guitar we just told them to skip.
- **Where a sale is counted:** GA4 records the event `affiliate_redirect` on every `/go/` click, tagged with product, placement and video. Amazon reports count actual orders by tracking ID. Use a separate YouTube tracking ID ([WORKFLOW.md](WORKFLOW.md) §0), so Amazon itself shows which sales came from YouTube.

## 4. Formats and the mix

| Format | Share of uploads | Length | Title formula | Thumbnail |
|---|---|---|---|---|
| **Worst-vs-best list** (main) | ~1 in 2 | 12–20 min | `[5] [Tier] [Gear] To NEVER Buy (And 5 Worth Your Money)` · `The 10 Worst And 10 Best [Gear] Under $X In 2026` | Auto-composited `EditorialThumbnail` (`warning` or `split`): giant 120px+ thick-stroked yellow/white/crimson caps (2–4 words max), red kicker or price tag, curved high-CTR arrow, close-up rim-lit guitar filling the frame, dark contrast scrim |
| **Long comparison** (search traffic) | ~1 in 3 | 8–12 min | `[A] vs [B] vs [C]: Which One Should You ACTUALLY Buy? (2026)` | Auto-composited `EditorialThumbnail` (`comparison`): giant bold yellow top hook (`WORTH $500 MORE?`), red kicker pill, glowing center `VS` badge, bold model + price pills (`D-18 $3,000` vs `D-28 $3,500`) over close-up side-by-side guitars |
| **"Who really makes…" documentary** (test) | ~1 in 6 | 15–22 min | `Who Really Makes [Brand] Guitars? The Answer May Surprise You` | Auto-composited `EditorialThumbnail` (`warning`): close-up headstock/workshop visual + giant yellow/white caps (`THE TRUTH` / `WHO MAKES IT?`) + red arrow |

**Script rules (all formats).** These come from what worked for Guitar Assembly, and the converter and templates assume them:
1. **Hook = price contradiction.** Open on two near-identical guitars at nearly the same price, where one has a better build (e.g. Fender CD-60S vs Epiphone DR-100: about $30–$60 apart, solid vs laminate top). Lead into the list within 45 seconds.
2. **Each entry opens with something physical:** "turn it over", "look at the soundhole edge", "check the 12th fret". Then the price math, then who the guitar is actually fine for.
3. **Every buy pick answers a skip pick.** Do 2–3 explicit callbacks per video ("remember number three on the skip list?").
4. **The ending:** one pattern that ties both lists together, a 3–4 point checklist, then a subscribe ask in the video's theme.
5. **Say what you did:** "We went through spec sheets, street prices and owner reviews." Never say "tested", "bench test", "blind test" or "luthiers recommend" unless it happened. Guitar Assembly's one video that promised a test it didn't do underperformed.

## 5. Stop

- **Accessory-only videos** (cables, capos, picks, loopers got 13–260 views). Fold accessories into lists instead (e.g. "5 guitar upgrades that are a waste of money").
- **Re-uploads.** In every one of the five cases, the second copy did worse.
- **Anything under 8 minutes.** 1–3 minute videos are too short for watch time and too long to be Shorts.
- **Unbacked claims in descriptions.** The old manifest says "We spent 50+ hours bench-testing", "audio samples" and "frequency charts", none of which exist. The new upload kits describe the real method.
- **Unverified specs.** Nothing gets voiced or published while a `[VERIFY]` marker remains, a product is unverified, or the video isn't signed off (enforced by `tools/script_to_scenes.js` and `tools/build_videos.js`). The first fact-check (28 Nov) overturned a lot. The FG800 is now the FG800J at about $260–$280. The D-X1E's top is HPL too. Three v02 picks went over budget or out of production. Prices move, so recheck them before every render.
- **AI images with fake brand logos.** Scene prompts ask for unbranded guitars; specs go in captions and on the page.

## 6. The backlog (#38–#62): don't upload the rest as-is

All 25 are rendered at 90–115 seconds, and about five are live (#38–#42). Uploading #43–#62 would repeat the format the data says to stop. Instead:
- **Use their research in long comparisons.** For example, #45 (FG800 vs FS800) and #47 (S6 vs FG800) feed roadmap title #10, "Yamaha FG800 vs FG830 vs FS800." #53 (Les Paul 50s vs 60s) and #52 (SG vs Squier Tele) feed the Epiphone and Les Paul list (#8).
- **Optional later:** cut true vertical Shorts (≤60s) from them that point to the long videos. This needs a 9:16 render.
- **Fact-check before reusing anything.** These were written without a verify step. For example, #41 D-18 vs D-28 describes the D-28's bracing as non-scalloped, which looks like the pre-2017 spec. Check Martin's current spec sheet before reusing any of it.

## 7. Roadmap (20 titles) and where each one lands on the site

Order: **v01 → v02 → #12 → #15**, then alternate lists and comparisons. #12 tests length directly, because our 1:48 version of the same topic already exists.

| # | Title | Format | Lands on | Status |
|---|---|---|---|---|
| 1 | 5 Beginner Acoustic Guitars To NEVER Buy (And 5 Worth Your Money) | list | `/videos/beginner-acoustic-guitars-to-avoid` | **v01: fact-checked 28 Nov; scenes.json in the pipeline, ready to render** |
| 2 | The 10 Worst And 10 Best Acoustic Guitars Under $1000 In 2026 | list | `/videos/acoustic-guitars-under-1000-worst-and-best` | **v02: fact-checked 28 Nov (3 picks swapped, approved); scenes.json in the pipeline, ready to render** |
| 3 | 5 Squier Guitars To NEVER Buy (And 5 That Beat Fender) | list | new companion page · links `/vs/squier-sonic-vs-affinity`, `/vs/squier-classic-vibe-50s-vs-60s` | idea |
| 4 | The 10 Worst And 10 Best Cheap Electric Guitars You Can Buy In 2026 | list | new · links `/vs/yamaha-pacifica-vs-squier-strat`, `/best/beginner-electric-guitar-kit` | idea |
| 5 | 5 Mid-Range Electric Guitars That Are Overpriced (And 5 That Are a Steal) | list | new · links `/best/electric-guitar-under-1000` | idea |
| 6 | 5 Yamaha Guitars To Skip (And 5 That Are Worth Every Penny) | list | new · links `/vs/yamaha-fg830-vs-fg800`, `/vs/yamaha-pacifica-012-vs-112v` | idea |
| 7 | The 5 Worst And 5 Best Guitars Under $500 For Beginners In 2026 | list | new · links `/best/acoustic-guitar-under-500` | idea |
| 8 | 5 Epiphone Les Pauls To NEVER Buy (And 3 That Embarrass Gibson) | list | new · links `/alternatives/epiphone-les-paul-standard`, `/vs/les-paul-vs-sg` | idea |
| 9 | 5 Famous Guitar Upgrades That Are a Waste of Money (And 5 That Actually Work) | list | new · links `/best/best-p90-pickups`, `/best/best-locking-tuners` | idea |
| 10 | Yamaha FG800 vs FG830 vs FS800: Which One Should You ACTUALLY Buy? | comparison | `/vs/yamaha-fg830-vs-fg800` (upgrade the page + embed) | idea |
| 11 | Squier vs Fender Stratocaster: What the Extra $900 Really Buys You | comparison | `/vs/fender-player-vs-american-professional` + new section | idea |
| 12 | Martin D-18 vs D-28: The Truth About Mahogany vs Rosewood | comparison | `/vs/martin-d18-vs-d28` (embed + fix bracing claim) | idea · **next after v02** |
| 13 | Pacifica 012 vs 112V vs 112VM: Don't Pay For the Wrong One | comparison | `/vs/yamaha-pacifica-012-vs-112v` | idea |
| 14 | Epiphone Les Paul vs Gibson Les Paul Studio: Is the Badge Worth $1,000? | comparison | `/alternatives/epiphone-les-paul-standard` | idea |
| 15 | Who Really Makes Squier Guitars? The Answer May Surprise You | documentary | new companion page | idea · **first documentary** |
| 16 | Who Really Makes Donner Guitars? (It's Not Who You Think) | documentary | new | idea |
| 17 | Why the Yamaha FG800 Is So Cheap (And Still So Good) | documentary | `/vs/yamaha-fg830-vs-fg800` | idea |
| 18 | Who Really Makes Epiphone Guitars Today? | documentary | new | idea |
| 19 | Who Really Makes Glarry Guitars? We Followed the Paper Trail | documentary | new | idea |
| 20 | Why Fender Made Squier: The Brand Built to Compete With Itself | documentary | new | idea |

Documentaries carry the highest factual risk. Factory rumours in this niche are often wrong, so every "who makes it" claim needs a public source (company filings, official statements, credible trade press) written into the script's fact-check list.

## 8. Site side: companion pages, guides, money pages

- **One video = one companion page** at `/videos/<slug>`, generated by `tools/build_videos.js` from `youtube/videos/<id>.json`:
  - **Above the fold:** a short answer, the video embed with clickable chapters, and a "skip this → buy this instead" table with a "Check price" button on each row.
  - **Below:** every pick with spec chips and who it's fine for, the pattern, the checklist, an FAQ, and a "how we picked" box.
  - **Schema:** Article, VideoObject with chapter Clips (Google "key moments"), ItemList, FAQPage and BreadcrumbList.
  - **Draft rule:** it stays a `noindex` draft until the video's facts are verified.
- **Supporting guides** at `/guides/<slug>`, one per recurring checklist item. These catch "how do I tell…" searches and pass readers into the companion and money pages. First: **solid top vs laminate** (built, live on next deploy). Next: what HPL is, what a guitar setup costs and when you need one, whether you need a pickup, and dreadnought vs concert size.
- **Money pages** (`/best/…`, `/vs/…`) get a "Watch before you buy" callout automatically once a related video is live (`crossLinkFrom` in the video file).
- **One topic, one URL.** Don't write a separate blog post that competes with a companion page for the same search.

## 9. Trust and compliance (non-negotiable)

- **Amazon disclosure:** "As an Amazon Associate I earn from qualifying purchases." goes in every description, pinned comment and page. The kits and pages include it.
- **Register the channel:** add the YouTube channel URL in Associates Central (Account settings → Website and mobile app list), so clicks from YouTube count as coming from a registered property.
- **Prices:** say "approximate street price", never "Amazon price". The button shows today's price.
- **Method:** say what you actually did: spec sheets, street prices, owner reviews. **Open decision:** the existing site carries "We test, we play" in its footer (390 files) and "hands-on testing / head-to-head bench test" in generated short answers (75–168 places). That contradicts this positioning unless George has played those guitars. See the final note in [WORKFLOW.md](WORKFLOW.md).
- **Link integrity:** run `node tools/audit_amazon_links.js` monthly. On 27 Nov it found 252 links in 93 files that opened the wrong product or a dead page. For example, every "Fender Player II Stratocaster" button opened a wireless system, and the Hal Leonard method book opened a saxophone mouthpiece.

## 10. Measurement and decision rules

**Weekly (Mondays, 30 min):**
- **YouTube Studio:** views, average view duration and CTR per video.
- **GA4:** `affiliate_redirect` by `video`, `placement` and `product_slug`, plus sessions by `utm_campaign`.
- **Amazon:** orders and earnings by tracking ID.

**Decision rules after the first four long videos (28 days each):**
- **If views rise but site clicks don't:** the description's top link or the pinned comment isn't working. Test the wording before changing the format.
- **If clicks rise but orders don't:** the buy picks are priced above what viewers expected, or the Amazon listings are weak. Check which products people order instead; Amazon's "items ordered" report shows it.
- **If median views stay under ~1,000** (2× the old median): fix titles and thumbnails before abandoning the format. Packaging is the usual cause.
- **If a format wins on views and orders:** move it to 2 in 3 uploads.

## 11. Cadence and capacity

- **Cadence:** one long video a week, alternating list and comparison, plus one supporting guide every two weeks.
- **Cost per long video:** about 55–85 AI scene images and 8,500–12,000 ElevenLabs characters (v01 ≈ 8.5K, v02 ≈ 11.9K). Four long videos a month needs roughly 40–50K characters on your ElevenLabs plan.

## 12. What changed on 27 Nov 2026 (not deployed yet)

- **Links:** 252 wrong or dead Amazon links fixed in 93 files, including the homepage, the quiz and the Player II Strat pages. `go.html` is now generated from `youtube/gear.json`; the live `/go/yamaha-fg800-acoustic-guitar` link currently opens the **FG830**, and this fixes it.
- **Mobile:** sideways scrolling fixed on every page (the logo was 441px wide in a 390px screen).
- **New pages:** a `/videos/` section with v01 and v02 as drafts, `/guides/solid-top-vs-laminate-acoustic-guitar`, and `sitemap-videos.xml`.
- **Deploy gap:** the 16 Nov commit (the `/go/` click tracker, `tracker.js` and quiz changes) was never pushed. The live site is still the version before it. Pushing deploys both.
