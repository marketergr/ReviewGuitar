# ReviewsGuitar — Persistent Project Brain

> Read this file at the start of every session in `ReviewsGuitar.com` or `ReviewGuitar/`. It stores environment constraints, `E:` drive offload rules, paths, video production state, and hard guardrails so nothing is forgotten or repeated across sessions.

---

## 1. Disk Space & `E:` Drive Rules (CRITICAL)

- **`C:` drive is tight (~1.7–2.0 GB free). `E:` drive has ~239 GB free.**
- On **2026-12-03**, writing `youtube/gear.json` and running `git status` crashed when `C:` hit 0 bytes free, truncating `gear.json` to 0 bytes and hanging the session for 20 hours.
- **ALWAYS check free space before heavy jobs:**
  ```powershell
  Get-PSDrive C, E | Select-Object Name, @{N='FreeGB';E={[math]::Round($_.Free/1GB,2)}}
  ```
  If `C:` drops below **1.0 GB free**, stop heavy writes/renders and warn George before proceeding.
- **ALWAYS offload ALL Remotion / pipeline temp, media, and render outputs to `E:`:**
  ```powershell
  $env:TEMP = "E:\remotion_temp"; $env:TMP = "E:\remotion_temp"
  cd "C:\ai playground\youtube-automation-funnel-package\youtube-automation-funnel-package"
  node pipeline.js --channel ReviewsGuitars --video <pipelineId> --action <generate|thumbnail|render> --public-dir "E:\reviewsguitar-pipeline\public" --out-dir "E:\reviewsguitar-pipeline\out"
  ```
- **Recovery rule:** If a file is ever truncated to 0 bytes after a disk-full error, restore it from Git immediately (`git checkout -- <path>`) and verify `Length > 0`.

---

## 2. Key Paths & Architecture

| What | Path |
|---|---|
| Workspace root | `c:\ai playground\ReviewsGuitar.com` |
| Live website repo (Vercel → `https://reviewsguitar.com`) | `c:\ai playground\ReviewsGuitar.com\ReviewGuitar` |
| Strategy & Playbook | `ReviewGuitar\youtube\STRATEGY.md`, `ReviewGuitar\youtube\WORKFLOW.md` |
| Gear & `/go/` link database | `ReviewGuitar\youtube\gear.json` |
| Video metadata JSONs & scripts | `ReviewGuitar\youtube\videos\vNN-*.json`, `ReviewGuitar\youtube\scripts\vNN-*.md` |
| Generated upload kits & companion pages | `ReviewGuitar\youtube\kits\`, `ReviewGuitar\videos\`, `ReviewGuitar\go.html` |
| Remotion pipeline directory | `C:\ai playground\youtube-automation-funnel-package\youtube-automation-funnel-package` |
| Pipeline channel scenes folder | `C:\ai playground\youtube-automation-funnel-package\youtube-automation-funnel-package\My Channels\ReviewsGuitars` |
| `E:` pipeline media (`--public-dir`) | `E:\reviewsguitar-pipeline\public` |
| `E:` rendered MP4s (`--out-dir`) | `E:\reviewsguitar-pipeline\out` |
| `E:` Remotion / Chrome / Node temp | `E:\remotion_temp` |

### Thumbnail Output Gotcha
`pipeline.js --action thumbnail` writes `thumbnail-final.jpg` inside the channel video folder on `C:`:
`C:\ai playground\youtube-automation-funnel-package\youtube-automation-funnel-package\My Channels\ReviewsGuitars\video-<pipelineId>-<slug>\thumbnail-final.jpg`
Copy it to `ReviewGuitar\images\videos\vNN-thumb.jpg` and **visually inspect it with `read_file`** before rendering the full MP4 (confirm no clipping, no overlap with the center `VS` circle or bottom-right YouTube timestamp zone).

---

## 3. Video Production Tracker

| Series ID | Roadmap # | Pipeline ID | Title | Format | Status | YouTube ID / Output |
|---|---|---|---|---|---|---|
| `v01` | #1 | `63` | 5 Beginner Acoustic Guitars To NEVER Buy (And 5 Worth Your Money) | `worst-best` | Published | `snmEmhNZLtU` |
| `v02` | #2 | `64` | The 10 Worst And 10 Best Acoustic Guitars Under $1000 In 2026 | `worst-best` | Published | `Cxiqbgi4sGc` |
| `v03` | #12 | `65` | Martin D-18 vs D-28: The Truth About Mahogany vs Rosewood (2026) | `comparison` | Published | `3lgXyzWDCmw` |
| `v04` | #15 | `66` | Who Really Makes Squier Guitars? The Answer May Surprise You | `documentary` | Published | `p6haQ40zQCs` |
| `v05` | #10 | `67` | Yamaha FG800 vs FG830 vs FS800: Which One Should You ACTUALLY Buy? (2026) | `comparison` | Published | `5Dk8qplBP6E` (`12:37`, 369.6 MB · `E:\reviewsguitar-pipeline\out\reviewsguitars_video_67.mp4`) |
| `v06` | #3 | `68` | 5 Squier Guitars To NEVER Buy (And 5 That Beat Fender) | `worst-best` | Scheduled (`Dec 10, 2026 5:00 PM`) | `UrIFa1qIZ8Y` (`14:48`, 414.3 MB · `E:\reviewsguitar-pipeline\out\reviewsguitars_video_68.mp4`) |
| `v07` | #11 | `69` | Squier vs Fender Stratocaster: What the Extra $900 Really Buys You (2026) | `comparison` | Scheduled (`Dec 10, 2026 12:00 AM`) | `xOf_zW1m9Yk` (`18:10`, 554.7 MB · `E:\reviewsguitar-pipeline\out\reviewsguitars_video_69.mp4`) |
| `v08` | #4 | `70` | The 10 Worst And 10 Best Cheap Electric Guitars You Can Buy In 2026 | `worst-best` | **Scheduled (`Dec 18, 2026 5:00 PM`)** | `n0AhbszberY` (`16:41`, 453.5 MB · `E:eviewsguitar-pipeline\outeviewsguitars_video_70.mp4`) |
| `v09` | #13 | `71` | Pacifica 012 vs 112V vs 112VM: Don't Pay For the Wrong One | `comparison` | Needs approval (script + fact-check ready, 2026-12-15) | — |
| `v10` | #5 | `72` | 5 Mid-Range Electric Guitars That Are Overpriced (And 5 That Are a Steal) | `worst-best` | Needs approval (script + fact-check ready, 2026-12-15) | — |
| `v11` | #14 | `73` | Epiphone Les Paul vs Gibson Les Paul Studio: Is the Badge Worth $1,000? | `comparison` | Needs approval (script + fact-check ready, 2026-12-15) | — |
| `v12` | #6 | `74` | 5 Yamaha Guitars To Skip (And 5 That Are Worth Every Penny) | `worst-best` | Needs approval (script + fact-check ready, 2026-12-15) | — |

- **Committed 2026-12-16:** `312d762f` *feat(youtube): publish v08 cheap electric guitars companion page + fix list-script parsing* — 33 files (+5,961/-18), staged explicitly, no `images/gear/*.png`. `main` is **ahead 1** of `origin/main`; the `git push` is blocked by the Brain-dashboard guard and must be run manually (`git push origin main`) so Vercel deploys `/videos/cheap-electric-guitars-worst-and-best` and the `/go/` links **before** the video goes live.
- **2026-12-16 (upload) — three `yt_studio.py` lessons.** (1) Playwright `connect_over_cdp` hangs when any Brave tab is frozen; fix without closing tabs: `GET http://127.0.0.1:9222/json/activate/<id>` on each frozen target. (2) `ensure_playlists` read the playlists page after a fixed 3.5 s wait, saw zero rows and **created a duplicate** *Guitars To NEVER Buy…* playlist (`PLP8IfyimvLF4`) — v08 was then assigned to the duplicate. Patched: it now waits for `ytcp-playlist-row` and prefers the id already in `channel-state.json`. The duplicate was deleted (George approved) and v08 re-assigned to `PLFDl38x4KOEQ` (now 4 videos). (3) The upload dialog's Done click left the video as a **draft** with the schedule unset; finishing it needs *Επεξεργασία πρόχειρου* → next → `set_visibility_modal(... 'SCHEDULE' ...)` → Done (`ytcp-uploads-dialog` reports `vis=false` but is interactive — don't wait for Playwright visibility). Helper scripts kept in `E:\claude-seo\work\` (`finish_v08.py`, `pl_list.py`, `pl_delete2.py`, `assign_pl.py`).
- **Next free IDs:** Series `v13`, Pipeline `#75`.
- **2026-12-16 — script-convention bug found and fixed.** The 10 "worth it" headings in the v08 script used `### Worth it #10: …` instead of the parser convention `### Number ten: …`, so `tools/lib/script.js` read `rank = null`: chapters came out as `Worth it #null: Worth it #10: …` and the on-screen kicker as `#null WORTH IT`, and 28 scenes fell back to AI stills instead of gear cards (which is why yesterday's interrupted run was missing exactly those 28 images). Fixed in `v08`, `v10` and `v12`, and `tools/lib/script.js` now also recognises `SKIP LIST` / `OVERPRICED` (never) and `WORTH-EVERY-PENNY` / `STEAL LIST` (best) section headings — before this, v10 and v12 were not parsed as lists at all (42/50 and 39/47 scenes would have been billed as AI stills; now 6 each). v08's scenes were rebuilt with `--force` and the measured audio durations merged back from `E:/claude-seo/work/v08-scenes-backup.json`, so **no audio was regenerated** — the re-run of `--action generate` produced 0 new ElevenLabs clips and 0 new images. Report: `E:/brain/reports/reviewsguitar-v08-render-2026-12-16.md`.
- **v08–v12 (2026-12-15):** scripts (`youtube/scripts/vNN-*.md`) + metadata (`youtube/videos/vNN-*.json`) written and validated (`node tools/build_videos.js --check` = 0 warnings; `node tools/script_to_scenes.js vNN --draft` = EXIT 0, 0 `[VERIFY]` for all 5). All 5 have `factCheck.status: "needs-approval"` — draft scenes only (`youtube/build/vNN/scenes.draft.json`), nothing written to the live pipeline, no ElevenLabs/OpenAI spend. Combined render cost once approved: ~49,280 ElevenLabs characters + ~25 AI stills + ~20 hero I2V clips across all 5. George approves one at a time by flipping `factCheck.status` to `"verified"` in its `youtube/videos/vNN-*.json`, then the Runbook (§3B) continues from step 3 (render).

---

## 3B. YouTube Studio Automation (`tools/yt_studio.py`) & Channel State

- **CLI:** `python -u tools/yt_studio.py <audit|setup-channel|upload|sync|pin>` (bilingual **English + Greek `el`** YouTube Studio UI safe, connects over Brave/Chrome CDP `http://127.0.0.1:9222` or `[::1]:9222`).
- **CDP Launch (if not running):**
  ```powershell
  & "C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe" --remote-debugging-port=9222 --user-data-dir="C:\Temp\brave-automation"
  ```
- **Live Playlists (`youtube/channel-state.json`):**
  - `worst-best`: *Guitars To NEVER Buy (And What's Worth Your Money)* → [`PLFDl38x4KOEQ`](https://www.youtube.com/playlist?list=PLFDl38x4KOEQ)
  - `comparison`: *Honest Guitar Comparisons (2026 Buying Guides)* → [`PLGErVSWPevUE`](https://www.youtube.com/playlist?list=PLGErVSWPevUE)
  - `documentary`: *Who Really Makes Your Guitar? (Factory Documentaries)* → [`PLTfCKUsBMRhA`](https://www.youtube.com/playlist?list=PLTfCKUsBMRhA)
- **One-Instruction Next Video Runbook** (when George says *"create the next video, publish and schedule"*):
  1. Verify specs/prices in `youtube/gear.json`; write `youtube/scripts/vNN-*.md` and `youtube/videos/vNN-*.json` (0 `[VERIFY]`).
  2. `node tools/build_videos.js` + `node tools/script_to_scenes.js vNN` (0 warnings).
  3. Render on `E:` (`$env:TEMP = "E:\remotion_temp"; $env:TMP = "E:\remotion_temp"; node pipeline.js --channel ReviewsGuitars --video <pipelineId> --action generate|thumbnail|render --public-dir "E:\reviewsguitar-pipeline\public" --out-dir "E:\reviewsguitar-pipeline\out"`). Copy & visually inspect `images/videos/vNN-thumb.jpg`.
  4. `node tools/build_videos.js` + `node validate_routes.js` + `git push` (so companion page & `/go/` links are live before upload).
  5. `python -u tools/yt_studio.py upload vNN --schedule "MMM D, YYYY" --time "H:MM AM/PM"` (or `--public`) — uploads MP4 + thumbnail, fills title/description/tags, assigns format playlist, sets End Screen, posts & pins comment (preserving schedule), writes `youtube.id` into `youtube/videos/vNN-*.json`, and runs `build_videos.js` + `validate_routes.js`.
  6. Stage intended files (excluding untracked `images/gear/*.png`), commit, and `git push`.

---

## 4. Hard Guardrails

1. **Never run legacy site generators** (`generate_bofu_pages.js`, `generate_pages.js`, `generate_seo.js`, `generate_comparisons.js`, `generate_sitemap.js`) — they overwrite months of in-place edits.
2. **Never hand-edit generated files** (`go.html`, `videos/*.html`, `guides/*.html`, `youtube/kits/*.md`, `sitemap-videos.xml`). Always rebuild via `node tools/build_videos.js`.
3. **Never commit untracked ~3 MB `images/gear/*.png` files** (`martin-d18.png`, `martin-d28.png`, `squier-*.png`). Stage specific files explicitly instead of blind `git add -A`.
4. **Honest methodology only:** Picks come from *manufacturer spec sheets, live US street prices, and owner reviews*. Never claim "bench-test", "hands-on", "we tested", "we played", or "audio samples".
5. **Fact-check gate:** `tools/script_to_scenes.js` refuses until zero `[VERIFY]` markers remain, every referenced product is `verified` in `youtube/gear.json`, and `factCheck.status` is `"verified"`.
6. **Verify `gear.json` image paths on disk:** Never point `"image"` to a nonexistent file; use `null` if no verified local photo exists.
7. **SEO & validation checks:** Keep `seo.title` + ` | ReviewsGuitar` ≤ 70 chars and `seo.metaDescription` ≤ 160 chars. Always verify `node tools/build_videos.js --check` (0 warnings), `node validate_routes.js` (0 missing files), and valid JSON-LD on any edited HTML page.
8. **ElevenLabs pronunciation:** Spell model codes phonetically in narration prose (`F-G-eight-hundred-J`, `F-G-eight-thirty`, `F-S-eight-hundred`, `F-S-eight-thirty`, `twenty-twenty-six`), while keeping normal model names in `##` chapter headings so `script_to_scenes.js` matches contenders cleanly.
9. **PowerShell 5.1 rules:** Windows PowerShell 5.1 does not support `&&` or `||` — use `;` and single-quoted heredocs (`@' ... '@ | node`) for inline scripts.
10. **Vercel privacy:** `.vercelignore` excludes `/*.md`, `/youtube/`, `/tools/`, `/GSC/`, etc. from public deployment on `reviewsguitar.com`.
11. **Standing cron:** Weekly Monday Review (`WORKFLOW.md` §9) — Mondays at 09:00 (`0 9 * * 1`).
