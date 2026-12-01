# Upload kit — v03: Martin D-18 vs D-28: The Truth About Mahogany vs Rosewood (2026)

> ✅ Fact-checked. Upload, then paste the YouTube video ID into `youtube/videos/v03-martin-d18-vs-d28.json` → `youtube.id`, set `status: "published"`, and run `node tools/build_videos.js`.

- Companion page: https://reviewsguitar.com/videos/martin-d18-vs-d28 
- Estimated runtime: **10.5 min** (from script word count at 150 wpm) — slightly under the 12–20 min target; ElevenLabs pacing and scene gaps usually decide the final length, so check the rendered duration
- Pipeline: `node pipeline.js --channel ReviewsGuitars --video 65 --action all` (after `node tools/script_to_scenes.js v03`)
- GA4 campaign: `v03_martin_d18_vs_d28`

## 1. Title (pick one, test the other with YouTube's A/B "Test & compare")
```text
Martin D-18 vs D-28: The Truth About Mahogany vs Rosewood (2026)
```
Alternates: `Martin D-18 vs D-28: Is the Extra $500 Actually Worth It? (2026)` · `Don't Buy a Martin D-28 Before Knowing This 2025 Spec Change (D-18 vs D-28)`

## 2. Thumbnail
- Text: **WORTH $500 MORE?**
- Brief: Two unbranded acoustic dreadnoughts side by side showing their backs (warm reddish-brown mahogany on the left, dark chocolate rosewood on the right). Bold yellow/white 'WORTH $500 MORE?' across top center, clean dark background, no logos.
- Image prompt (pipeline / Higgsfield): `Two unbranded acoustic dreadnought guitars standing side by side on a dark studio background, showing the warm reddish mahogany back on the left and dark streaked rosewood back on the right, dramatic warm rim lighting, clean empty space at the top for text, no logos, no text, photorealistic, 16:9`
- Rule: one guitar, one warning word, one arrow or price tag. No fake brand logos.

## 3. Description (paste as-is — 2143 / 5000 chars)
```text
Two flagship Martin dreadnoughts.
👉 Full spec-by-spec breakdown & today's prices: https://reviewsguitar.com/videos/martin-d18-vs-d28?utm_source=youtube&utm_medium=video_desc&utm_campaign=v03_martin_d18_vs_d28&utm_content=top_link

🎸 GUITARS COMPARED (today's price)
1. Martin D-18 Standard Series (Dry, punchy & focused · ~$3,000): https://reviewsguitar.com/go/martin-d18?utm_source=youtube&utm_medium=video_desc&utm_campaign=v03_martin_d18_vs_d28&utm_content=cmp_1
2. Martin D-28 Standard Series (Deep bass & lush overtones · ~$3,500): https://reviewsguitar.com/go/martin-d28?utm_source=youtube&utm_medium=video_desc&utm_campaign=v03_martin_d18_vs_d28&utm_content=cmp_2
+ Also mentioned — Martin HD-28 Standard Series: https://reviewsguitar.com/go/martin-hd28?utm_source=youtube&utm_medium=video_desc&utm_campaign=v03_martin_d18_vs_d28&utm_content=bonus_1

⏱️ CHAPTERS (ESTIMATED — rebuild after render for real times)
0:00 Intro
1:07 What's Actually Identical Now
2:25 What $500 Actually Buys You
3:34 Martin D-18: The Dry, Focused Voice
5:00 Martin D-28: The Rosewood Cannon
6:28 The HD-28 Question
7:32 Who Should Buy Which
8:50 Recap + checklist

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
