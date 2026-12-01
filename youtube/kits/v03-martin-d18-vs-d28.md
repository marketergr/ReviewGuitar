# Upload kit — v03: Martin D-18 vs D-28: The Truth About Mahogany vs Rosewood (2026)

> ✅ Fact-checked. Upload, then paste the YouTube video ID into `youtube/videos/v03-martin-d18-vs-d28.json` → `youtube.id`, set `status: "published"`, and run `node tools/build_videos.js`.

- Companion page: https://reviewsguitar.com/videos/martin-d18-vs-d28 
- Estimated runtime: **10.3 min** (from rendered scenes) — slightly under the 12–20 min target; ElevenLabs pacing and scene gaps usually decide the final length, so check the rendered duration
- Pipeline: `node pipeline.js --channel ReviewsGuitars --video 65 --action all` (after `node tools/script_to_scenes.js v03`)
- GA4 campaign: `v03_martin_d18_vs_d28`

## 1. Title (pick one, test the other with YouTube's A/B "Test & compare")
```text
Martin D-18 vs D-28: The Truth About Mahogany vs Rosewood (2026)
```
Alternates: `Martin D-18 vs D-28: Is the Extra $500 Actually Worth It? (2026)` · `Don't Buy a Martin D-28 Before Knowing This 2025 Spec Change (D-18 vs D-28)`

## 2. Thumbnail
- Text: **WORTH $500 MORE?**
- Brief: High-CTR comparison: giant bold yellow/black-stroked 'WORTH $500 MORE?' across top with red 'SAME BRACING NOW!' kicker, glowing red VS circle center, bold white/amber D-18 ($3,000) vs white/green D-28 ($3,500) bottom callouts over close-up mahogany vs rosewood dreadnought backs.
- Image prompt (pipeline / Higgsfield): `High-CTR YouTube thumbnail photography: close-up of two unbranded acoustic dreadnought guitar backs standing side by side filling the lower two-thirds of the frame — rich warm reddish mahogany on the left, dark streaked East Indian rosewood on the right, clean dark negative space across the top third for giant overlay typography, dramatic studio rim lighting, vivid wood grain contrast, no logos, no text, photorealistic, 16:9`
- Rule: one guitar, one warning word, one arrow or price tag. No fake brand logos.

## 3. Description (paste as-is — 2093 / 5000 chars)
```text
Two flagship Martin dreadnoughts.
👉 Full spec-by-spec breakdown & today's prices: https://reviewsguitar.com/videos/martin-d18-vs-d28?utm_source=youtube&utm_medium=video_desc&utm_campaign=v03_martin_d18_vs_d28&utm_content=top_link

🎸 GUITARS COMPARED (today's price)
1. Martin D-18 Standard Series (Dry, punchy & focused · ~$3,000): https://reviewsguitar.com/go/martin-d18?utm_source=youtube&utm_medium=video_desc&utm_campaign=v03_martin_d18_vs_d28&utm_content=cmp_1
2. Martin D-28 Standard Series (Deep bass & lush overtones · ~$3,500): https://reviewsguitar.com/go/martin-d28?utm_source=youtube&utm_medium=video_desc&utm_campaign=v03_martin_d18_vs_d28&utm_content=cmp_2
+ Also mentioned — Martin HD-28 Standard Series: https://reviewsguitar.com/go/martin-hd28?utm_source=youtube&utm_medium=video_desc&utm_campaign=v03_martin_d18_vs_d28&utm_content=bonus_1

⏱️ CHAPTERS
0:00 Intro
1:12 What's Actually Identical Now
2:27 What $500 Actually Buys You
3:33 Martin D-18: The Dry, Focused Voice
4:55 Martin D-28: The Rosewood Cannon
6:18 The HD-28 Question
7:25 Who Should Buy Which
8:41 Recap + checklist

✔️ BEFORE YOU BUY: Check the build year if buying used: pre-2025 D-28s have non-scalloped bracing and a noticeably tighter, stiffer feel than current GE-scalloped models. Test both with your actual role in mind: sing over an open G chord on each — notice whether rosewood overtones support or compete with your voice. Decide if the $500 gap is better spent on rosewood or on a D-18 plus a quality aftermarket pickup and studio mic. If you're also eyeing the HD-28 (~$3,700), remember the bracing gap is gone — you're mainly paying ~$200 for herringbone trim and vintage inlays.

How we pick: manufacturer spec sheets, US street prices and owner reviews — not lab tests. Prices are approximate at the time of recording and change often.

As an Amazon Associate I earn from qualifying purchases. Links marked /go/ open Amazon; buying through them supports the channel at no extra cost to you.

Which one would you pick — and why? Tell us in the comments.

#martinguitar #martind18 #martind28
```

## 4. Pinned comment (post and pin right after publishing)
```text
⚡ Quick links (today's prices):
🎸 Martin D-18 Standard Series: https://reviewsguitar.com/go/martin-d18?utm_source=youtube&utm_medium=pinned_comment&utm_campaign=v03_martin_d18_vs_d28&utm_content=pin_cmp_1
🎸 Martin D-28 Standard Series: https://reviewsguitar.com/go/martin-d28?utm_source=youtube&utm_medium=pinned_comment&utm_campaign=v03_martin_d18_vs_d28&utm_content=pin_cmp_2
📋 Full spec breakdown + buyer's checklist: https://reviewsguitar.com/videos/martin-d18-vs-d28?utm_source=youtube&utm_medium=pinned_comment&utm_campaign=v03_martin_d18_vs_d28&utm_content=pin_full_list
(As an Amazon Associate I earn from qualifying purchases.)
```

## 5. Tags (Studio → Tags)
```text
martin d18 vs d28, martin d-18 vs d-28 2026, mahogany vs rosewood acoustic guitar, martin d-18 standard series, martin d-28 standard series, martin standard series 2025 refresh, martin d-28 ge scalloped bracing, martin d28 vs hd28, best martin dreadnought
```

## 6. Cards & end screen
- Card at **Intro** → v02 — The 10 Worst And 10 Best Acoustic Guitars Under $1000
- Card at **The HD-28 question** → v01 — 5 Beginner Acoustic Guitars To NEVER Buy
- End screen: "Best for viewer" video + Subscribe. Point the end screen at the next worst/best list once it exists.

## 7. After publishing (same day)
1. Paste the video ID into `youtube/videos/v03-martin-d18-vs-d28.json` → `youtube.id`, add `publishDate` and `durationSeconds`, set `status: "published"`.
2. `node tools/build_videos.js` — embeds the video, adds VideoObject + key moments, cross-links the money pages, updates sitemaps.
3. Push to deploy, then request indexing for https://reviewsguitar.com/videos/martin-d18-vs-d28 in Search Console.
4. Click every /go/ link in the live description once (they should land on the right Amazon product page).
