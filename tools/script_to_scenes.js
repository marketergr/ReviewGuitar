#!/usr/bin/env node
/**
 * script_to_scenes.js — turn a long-form narration script into the Remotion pipeline's scenes.json.
 *
 *   node tools/script_to_scenes.js v01            # fact-checked script -> pipeline folder (video-<pipelineId>-<slug>)
 *   node tools/script_to_scenes.js v01 --draft    # unverified: write youtube/build/v01/scenes.draft.json + verify report only
 *   node tools/script_to_scenes.js v01 --force    # overwrite an existing scenes.json that already has generated audio
 *
 * Then, in the pipeline folder:  node pipeline.js --channel ReviewsGuitars --video <pipelineId> --action all
 *
 * Gate: refuses to write to the pipeline while any [VERIFY] marker is left in the script, any product the
 * video uses is unverified in youtube/gear.json, or the video's factCheck.status isn't "verified" —
 * ElevenLabs would read unverified claims aloud, and every regeneration costs voice credits.
 */
const fs = require('fs');
const path = require('path');
const { ROOT, config, readJSON, loadGear } = require('./lib/site');
const { parseScript } = require('./lib/script');

const [, , vidArg, ...flags] = process.argv;
const DRAFT = flags.includes('--draft');
const FORCE = flags.includes('--force');
if (!vidArg) { console.log('Usage: node tools/script_to_scenes.js <video id, e.g. v01> [--draft] [--force]'); process.exit(0); }

const vfile = fs.readdirSync(path.join(ROOT, 'youtube', 'videos')).find(f => f.startsWith(vidArg + '-') || f === vidArg + '.json');
if (!vfile) { console.error(`No youtube/videos/${vidArg}-*.json`); process.exit(1); }
const video = readJSON(path.join('youtube', 'videos', vfile));
const gear = loadGear();
const parsed = parseScript(path.join(ROOT, video.script));

// ---------- scene splitting: ~18–45 spoken words per scene (≈7–18 s) so the picture changes often ----------
const MIN = 18, MAX = 45;
const words = s => s.split(/\s+/).filter(Boolean).length;
function chunk(paragraphs) {
  const out = [];
  let buf = [], brl = null;
  const push = () => { if (buf.length) { out.push({ text: buf.join(' '), broll: brl }); buf = []; } };
  for (const p of paragraphs) {
    const sentences = p.text.match(/[^.!?]+[.!?]+["')\]]*|[^.!?]+$/g) || [p.text];
    for (const s0 of sentences) {
      const s = s0.trim(); if (!s) continue;
      if (buf.length && words(buf.join(' ') + ' ' + s) > MAX) push();
      if (!buf.length) brl = p.broll;
      buf.push(s);
      if (words(buf.join(' ')) >= MIN && /[.!?]["')\]]*$/.test(s) && words(buf.join(' ')) >= 30) push();
    }
    if (words(buf.join(' ')) >= MIN) push();
  }
  push();
  // merge a dangling short tail into the previous scene
  for (let i = out.length - 1; i > 0; i--) if (words(out[i].text) < 10) { out[i - 1].text += ' ' + out[i].text; out.splice(i, 1); }
  return out;
}

// ---------- visuals: unbranded, factual-looking, varied ----------
const STYLE = 'photorealistic, cinematic studio lighting, shallow depth of field, no logos, no brand names, no readable text, 16:9';
const SHOTS = ['wide shot', 'medium close-up', 'macro detail', 'over-the-shoulder shot of hands', 'low-angle hero shot', 'top-down flat lay'];
const MOOD = { hook: 'neutral dark showroom', never: 'cool desaturated light with a faint red rim light', best: 'warm golden light', recap: 'neutral dark showroom', other: 'neutral dark showroom' };
function gearFor(section) {
  const n = (section.name || '').toLowerCase();
  let best = null, len = 0;
  for (const [k, g] of Object.entries(gear.items)) {
    const nm = g.name.toLowerCase().replace(/\s*\(.*\)$/, '');
    const core = nm.split(' ').slice(0, 2).join(' ');
    if ((n.includes(nm) || n.includes(core)) && nm.length > len) { best = { key: k, ...g }; len = nm.length; }
  }
  return best;
}
const unbrand = s => s.replace(/\b(Martin|Taylor|Yamaha|Fender|Squier|Epiphone|Gibson|Seagull|Rogue|Luna|Ovation|Applause|Guild|Eastman)\b\s*/g, '').replace(/\s{2,}/g, ' ').trim();
function promptFor(scene, section, i) {
  const g = gearFor(section);
  const body = g ? `${unbrand((g.specs && g.specs.body) || 'acoustic')} acoustic guitar` : 'acoustic guitar';
  const base = scene.broll ? unbrand(scene.broll) : `${body} on a stand`;
  return `${SHOTS[i % SHOTS.length]}: ${base}. ${MOOD[section.kind] || MOOD.other}. Unbranded generic ${body}, ${STYLE}`;
}

// ---------- captions (RockCaption: keep to a few words) ----------
function caption(section, scene, idxInSection) {
  const g = gearFor(section);
  if (idxInSection === 0 && (section.kind === 'never' || section.kind === 'best')) {
    const tag = section.kind === 'never' ? 'SKIP' : 'WORTH IT';
    const spec = g && g.specs ? [g.specs.top, g.price && g.price.label].filter(x => x && x !== 'check').join(' · ') : '';
    return `#${section.rank} ${tag}: ${section.name.replace(/,.*$/, '')}${spec ? ' — ' + spec : ''}`;
  }
  const first = scene.text.split(/(?<=[.!?])\s/)[0].replace(/["“”]/g, '');
  const w = first.split(/\s+/);
  return w.length > 9 ? w.slice(0, 9).join(' ') + '…' : first;
}

// ---------- build ----------
const pid = String(video.pipelineId).padStart(2, '0');
const scenes = [];
for (const section of parsed.sections) {
  chunk(section.paragraphs).forEach((sc, i) => {
    const n = String(scenes.length + 1).padStart(2, '0');
    scenes.push({
      id: `scene-${n}`,
      chapter: section.chapter,
      caption: caption(section, sc, i),
      image: `scenes/reviewsguitars/video-${pid}/scene-${n}.png`,
      audio: `audio/reviewsguitars/video-${pid}/scene-${n}.mp3`,
      audioStartSeconds: 0,
      durationInSeconds: Math.ceil(words(sc.text) / ((config.wordsPerMinute || 150) / 60)) + 0.5,
      status: 'pending',
      script: sc.text,
      prompt: promptFor(sc, section, scenes.length)
    });
  });
}
const totalSec = scenes.reduce((a, s) => a + s.durationInSeconds, 0) + (config.introSeconds || 2) + 4;
const chars = scenes.reduce((a, s) => a + s.script.length, 0);

console.log(`${video.id} "${parsed.title}"`);
console.log(`  ${parsed.sections.length} chapters · ${scenes.length} scenes · ${parsed.words} spoken words · ~${(totalSec / 60).toFixed(1)} min`);
console.log(`  cost check: ${scenes.length} AI images + 1 thumbnail · ~${chars.toLocaleString()} ElevenLabs characters`);
if (totalSec / 60 < 12) console.log(`  length: under the 12–20 min target — check the rendered duration; add depth only with facts you can verify.`);

// ---------- gate: no open [VERIFY] markers, every product verified, and the video signed off ----------
const reportDir = path.join(ROOT, 'youtube', 'build', video.id);
const gearKeys = [...new Set([
  ...(video.never || []).flatMap(n => [n.gear, n.instead]),
  ...(video.best || []).map(b => b.gear)
].filter(Boolean))];
const gearMissing = gearKeys.filter(k => !gear.items[k]);
const gearUnverified = gearKeys.filter(k => gear.items[k] && (gear.items[k].verify || {}).status !== 'verified');
const fc = video.factCheck || {};
const signedOff = fc.status === 'verified';
if (parsed.verify.length || gearMissing.length || gearUnverified.length || !signedOff) {
  const byChapter = {};
  for (const v of parsed.verify) (byChapter[v.chapter] = byChapter[v.chapter] || []).push(v.marker);
  const sections = Object.entries(byChapter).map(([c, ms]) => `## ${c}\n${ms.map(m => `- [ ] ${m.replace(/^\[VERIFY:?\s*|\]$/g, '') || 'verify the claim in this sentence'}`).join('\n')}`);
  if (gearMissing.length || gearUnverified.length) sections.push(`## Products (youtube/gear.json)\n${[...gearMissing.map(k => `- [ ] \`${k}\` is not in gear.json`), ...gearUnverified.map(k => `- [ ] \`${k}\` (${gear.items[k].name}): verify.status is "${(gear.items[k].verify || {}).status}"`)].join('\n')}`);
  if (!signedOff) sections.push(`## Sign-off\n- [ ] factCheck.status is "${fc.status}" in youtube/videos/${vfile}${fc.notes ? `\n\n> ${fc.notes}` : ''}`);
  const md = `# Fact-check list — ${video.id}: ${parsed.title}\n\nGenerated ${new Date().toISOString().slice(0, 10)}. Resolve each item in \`${video.script}\` (fix the sentence, then delete the [VERIFY] marker). If a check overturns a pick, swap the guitar — don't soften the claim.\n\n${sections.join('\n\n')}\n\nWhen everything above is done: set each product's \`verify.status\` to \`"verified"\` (with sources) in youtube/gear.json, set \`factCheck.status\` to \`"verified"\` in youtube/videos/${vfile}, then run \`node tools/script_to_scenes.js ${video.id}\`.\n`;
  fs.mkdirSync(reportDir, { recursive: true });
  fs.writeFileSync(path.join(reportDir, 'verify-report.md'), md);
  if (DRAFT) {
    fs.writeFileSync(path.join(reportDir, 'scenes.draft.json'), JSON.stringify(scenes, null, 2));
    console.log(`\n  DRAFT written: youtube/build/${video.id}/scenes.draft.json (the pipeline only reads scenes.json, so this can't be rendered by accident)`);
  }
  if (parsed.verify.length) console.log(`  ${parsed.verify.length} [VERIFY] markers open`);
  if (gearMissing.length) console.log(`  products missing from gear.json: ${gearMissing.join(', ')}`);
  if (gearUnverified.length) console.log(`  products not verified: ${gearUnverified.join(', ')}`);
  if (!signedOff) console.log(`  factCheck.status is "${fc.status}" (needs "verified")`);
  console.log(`  -> youtube/build/${video.id}/verify-report.md`);
  console.log(`\n  BLOCKED: not writing to the pipeline until the fact-check is signed off.`);
  process.exit(DRAFT ? 0 : 1);
}
// a clean run clears any stale report
if (fs.existsSync(path.join(reportDir, 'verify-report.md'))) fs.unlinkSync(path.join(reportDir, 'verify-report.md'));

// ---------- write to the pipeline ----------
const chanDir = path.join(config.pipelineDir, 'My Channels', config.pipelineChannel);
if (!fs.existsSync(chanDir)) { console.error(`Pipeline channel folder not found: ${chanDir} (set pipelineDir in youtube/config.json)`); process.exit(1); }
const existing = fs.readdirSync(chanDir).find(d => d.startsWith(`video-${pid}-`));
const folder = path.join(chanDir, existing || `video-${pid}-${video.slug}`);
fs.mkdirSync(folder, { recursive: true });
const scenesPath = path.join(folder, 'scenes.json');
if (fs.existsSync(scenesPath) && !FORCE) {
  const old = JSON.parse(fs.readFileSync(scenesPath, 'utf8'));
  if (old.some(s => s.status === 'ok')) { console.error(`\n  ${scenesPath} already has generated audio. Re-run with --force to replace it (and delete the old audio/images for video ${pid} so they regenerate).`); process.exit(1); }
}
fs.writeFileSync(scenesPath, JSON.stringify(scenes, null, 2));
const y = video.youtube || {};
fs.writeFileSync(path.join(folder, 'VIDEO.md'), `# Video ${pid} — ${y.title}

- **Channel:** ${config.pipelineChannel}
- **Status:** 🟡 Pending Generation
- **Series id:** ${video.id} (youtube/videos/${vfile})
- **Companion page:** ${config.site}/videos/${video.slug}
- **Upload kit:** ReviewGuitar/youtube/kits/${video.id}-${video.slug}.md

## Production checklist
- [ ] Voiceover audio generated
- [ ] Scene images generated
- [ ] Audio durations patched into scenes.json
- [ ] Thumbnail generated (\`thumbnail-raw.png\`)
- [ ] Remotion render complete
- [ ] Watched end to end (no mispronounced model names, no fake logos in images)

## Thumbnail
- **Text overlay (add in editor):** ${(y.thumbnail || {}).text || ''}
- **Image Generation Prompt:** ${(y.thumbnail || {}).prompt || ''}
`);
console.log(`\n  Wrote ${scenes.length} scenes -> ${scenesPath}`);
console.log(`  Next: cd "${config.pipelineDir}" && node pipeline.js --channel ${config.pipelineChannel} --video ${video.pipelineId} --action all`);
console.log(`  Then: node tools/build_videos.js   (reads the real durations -> chapters in the kit and on the page)`);
