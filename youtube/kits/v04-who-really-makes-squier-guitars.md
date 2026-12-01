# Upload kit — v04: Who Really Makes Squier Guitars? The Answer May Surprise You

> ✅ Fact-checked. Upload, then paste the YouTube video ID into `youtube/videos/v04-who-really-makes-squier-guitars.json` → `youtube.id`, set `status: "published"`, and run `node tools/build_videos.js`.

- Companion page: https://reviewsguitar.com/videos/who-really-makes-squier-guitars 
- Estimated runtime: **10.1 min** (from script word count at 150 wpm) — slightly under the 12–20 min target; ElevenLabs pacing and scene gaps usually decide the final length, so check the rendered duration
- Pipeline: `node pipeline.js --channel ReviewsGuitars --video 66 --action all` (after `node tools/script_to_scenes.js v04`)
- GA4 campaign: `v04_who_makes_squier`

## 1. Title (pick one, test the other with YouTube's A/B "Test & compare")
```text
Who Really Makes Squier Guitars? The Answer May Surprise You
```
Alternates: `There Is No Squier Factory: Who Actually Builds Your Squier Guitar?` · `Who Really Makes Squier Guitars in 2026? (Decode Your Serial Number)`

## 2. Thumbnail
- Text: **THE TRUTH IS OUT**
- Brief: High-CTR documentary warning layout: close-up vintage-tinted electric guitar headstock on the right half under dramatic warm rim light, clean dark left half with red 'NO SQUIER FACTORY' kicker, giant yellow/black-stroked 'THE TRUTH IS OUT', crisp white 'WHO MAKES SQUIER?', red curved arrow pointing straight at the headstock, and '$210 VS $500' badge.
- Image prompt (pipeline / Higgsfield): `High-CTR YouTube thumbnail photography: dramatic close-up of a single unbranded vintage-tinted maple electric guitar headstock and tuners positioned on the right half of the frame, clean dark moody studio negative space across the entire left half for giant overlay typography, sharp metallic reflections on chrome tuning keys, dramatic warm amber rim light against deep charcoal backdrop, zero logos, zero text, photorealistic, 16:9`
- Rule: one guitar, one warning word, one arrow or price tag. No fake brand logos.

## 3. Description (paste as-is — 2398 / 5000 chars)
```text
Flip over a $210 Squier Sonic and a $500 Squier Classic Vibe.
👉 Full factory & serial-number decoder + today's prices: https://reviewsguitar.com/videos/who-really-makes-squier-guitars?utm_source=youtube&utm_medium=video_desc&utm_campaign=v04_who_makes_squier&utm_content=top_link

🎸 MODELS & TIERS FEATURED (today's price)
1. Squier Sonic Stratocaster (Entry Tier · ~$210): https://reviewsguitar.com/go/squier-sonic-stratocaster?utm_source=youtube&utm_medium=video_desc&utm_campaign=v04_who_makes_squier&utm_content=doc_1
2. Squier Affinity Series Stratocaster (Mid-Entry Tier · ~$280–$330): https://reviewsguitar.com/go/squier-affinity-stratocaster?utm_source=youtube&utm_medium=video_desc&utm_campaign=v04_who_makes_squier&utm_content=doc_2
3. Squier Classic Vibe '60s Stratocaster (Flagship Squier · ~$450–$500): https://reviewsguitar.com/go/squier-classic-vibe-60s-strat?utm_source=youtube&utm_medium=video_desc&utm_campaign=v04_who_makes_squier&utm_content=doc_3

⏱️ CHAPTERS (ESTIMATED — rebuild after render for real times)
0:00 Intro
1:05 The Violin Maker From 1890
1:48 1982: The Japanese Squier That Embarrassed Fender USA
3:10 The Great Asian Factory Shift
4:17 Who Builds Your Squier Today
5:47 Decode Your Squier Serial Number Right Now
7:02 Does the Factory Even Matter in 2026?
8:31 Recap + checklist

✔️ BEFORE YOU BUY: Flip the headstock and read the prefix + first two digits (e.g., IC/ICS = Indonesia Cor-Tek, CY = China Yako, CGS = China Grand Reward; first two digits = build year). Don't buy or reject a Squier purely by country sticker — compare pickups (ceramic vs Alnico), nut material (synthetic vs bone), and bridge hardware. Use Fender's official Serial Number Lookup tool to verify modern models, remembering that historical Squier logs aren't 100% complete. If you want the best long-term value in Squier's current lineup, step up from Sonic (~$210) or Affinity (~$280–$330) to a Classic Vibe (~$450–$500) for Alnico pickups and a bone nut.

Sources: Fender official history & support docs, trade press (Guitar World, Reverb), manufacturer spec sheets, and live US street prices.

As an Amazon Associate I earn from qualifying purchases. Links marked /go/ open Amazon; buying through them supports the channel at no extra cost to you.

Flip your headstock and drop your serial prefix in the comments — let's see where yours was built!

#squier #fender #guitarhistory
```

## 4. Pinned comment (post and pin right after publishing)
```text
⚡ Quick links (factory decoder + today's prices):
🔎 Serial-number decoder table + full sources: https://reviewsguitar.com/videos/who-really-makes-squier-guitars?utm_source=youtube&utm_medium=pinned_comment&utm_campaign=v04_who_makes_squier&utm_content=pin_decoder
🎸 Squier Affinity Series Stratocaster: https://reviewsguitar.com/go/squier-affinity-stratocaster?utm_source=youtube&utm_medium=pinned_comment&utm_campaign=v04_who_makes_squier&utm_content=pin_doc_1
🎸 Squier Classic Vibe '60s Stratocaster: https://reviewsguitar.com/go/squier-classic-vibe-60s-strat?utm_source=youtube&utm_medium=pinned_comment&utm_campaign=v04_who_makes_squier&utm_content=pin_doc_2
(As an Amazon Associate I earn from qualifying purchases.)
```

## 5. Tags (Studio → Tags)
```text
who really makes squier guitars, who makes squier guitars, squier factory, squier serial number lookup, cor-tek indonesia squier, pt cort squier classic vibe, fujigen squier jv, squier history, squier sonic vs affinity vs classic vibe, fender squier
```

## 6. Cards & end screen
- Card at **Does the factory matter in 2026?** → v03 — Martin D-18 vs D-28: The Truth About Mahogany vs Rosewood
- Card at **Recap + checklist** → v02 — The 10 Worst And 10 Best Acoustic Guitars Under $1000
- End screen: "Best for viewer" video + Subscribe. Point the end screen at the next worst/best list once it exists.

## 7. After publishing (same day)
1. Paste the video ID into `youtube/videos/v04-who-really-makes-squier-guitars.json` → `youtube.id`, add `publishDate` and `durationSeconds`, set `status: "published"`.
2. `node tools/build_videos.js` — embeds the video, adds VideoObject + key moments, cross-links the money pages, updates sitemaps.
3. Push to deploy, then request indexing for https://reviewsguitar.com/videos/who-really-makes-squier-guitars in Search Console.
4. Click every /go/ link in the live description once (they should land on the right Amazon product page).
